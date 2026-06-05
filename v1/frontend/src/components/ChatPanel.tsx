import React, { useState, useRef, useEffect } from 'react';
import { Send, Coffee, Salad, Flame, Sparkles, Mic } from 'lucide-react';

interface Message {
  role: 'user' | 'agent';
  content: string;
  timestamp?: string;
}

interface ChatPanelProps {
  messages: Message[];
  onSend: (message: string) => void;
  isProcessing: boolean;
  status: string;
}

const QUICK_ACTIONS = [
  { label: 'Cappuccino from Third Wave Coffee', icon: Coffee, query: 'Order a cappuccino from Third Wave Coffee to my home address' },
  { label: 'Healthy lunch under ₹500', icon: Salad, query: 'Order a healthy vegetarian lunch under ₹500' },
  { label: 'Biryani to home', icon: Flame, query: 'Order chicken biryani to my home address' },
];

const ChatPanel: React.FC<ChatPanelProps> = ({ messages, onSend, isProcessing, status }) => {
  const [input, setInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Speech recognition setup
  const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const recognitionRef = useRef<any>(null);
  const silenceTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const inputValueRef = useRef('');
  const latestPropsRef = useRef({ onSend, isProcessing });

  useEffect(() => {
    inputValueRef.current = input;
  }, [input]);

  useEffect(() => {
    latestPropsRef.current = { onSend, isProcessing };
  }, [onSend, isProcessing]);

  useEffect(() => {
    if (SpeechRecognition) {
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = true;
      recognitionRef.current.interimResults = true;
      
      const sendInputIfAny = () => {
        const text = inputValueRef.current.trim();
        const props = latestPropsRef.current;
        if (text && !props.isProcessing) {
          props.onSend(text);
          setInput('');
          inputValueRef.current = '';
        }
        if (recognitionRef.current) {
          recognitionRef.current.stop();
        }
        setIsListening(false);
      };

      recognitionRef.current.onresult = (event: any) => {
        let interimTranscript = '';
        let finalTranscript = '';
        
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalTranscript += event.results[i][0].transcript;
          } else {
            interimTranscript += event.results[i][0].transcript;
          }
        }
        
        const text = finalTranscript || interimTranscript;
        if (text) {
          setInput(text);
        }

        // Reset silence timeout
        if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
        silenceTimeoutRef.current = setTimeout(() => {
          sendInputIfAny();
        }, 6000);
      };

      recognitionRef.current.onerror = (event: any) => {
        console.error('Speech recognition error', event.error);
        setIsListening(false);
        if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
      };

      recognitionRef.current.onend = () => {
        setIsListening(false);
        if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
      };
    }
    
    return () => {
      if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
    }
  }, [SpeechRecognition]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isProcessing) return;
    
    // Stop recording if running
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
    }
    
    onSend(input.trim());
    setInput('');
  };

  const handleQuickAction = (query: string) => {
    if (isProcessing) return;
    onSend(query);
  };

  const toggleListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
    } else {
      if (recognitionRef.current) {
        setInput(''); // clear input when starting new recording
        inputValueRef.current = '';
        recognitionRef.current.start();
        setIsListening(true);
        
        // Start initial timeout
        if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
        silenceTimeoutRef.current = setTimeout(() => {
          const text = inputValueRef.current.trim();
          const props = latestPropsRef.current;
          if (text && !props.isProcessing) {
            props.onSend(text);
            setInput('');
            inputValueRef.current = '';
          }
          recognitionRef.current?.stop();
          setIsListening(false);
        }, 6000);
      } else {
        alert('Speech recognition is not supported in your browser.');
      }
    }
  };

  return (
    <div className="glass-panel flex flex-col h-full min-h-0">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-white/[0.06]">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-swiggy" />
          <span className="text-sm font-semibold text-ink-primary">Agent Chat</span>
        </div>
        {isProcessing && (
          <span className="text-[10px] font-mono text-swiggy animate-pulse">
            Processing...
          </span>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 min-h-0">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-8">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-swiggy/20 to-accent-purple/20 border border-white/[0.06] flex items-center justify-center mb-4">
              <Sparkles className="w-8 h-8 text-swiggy" />
            </div>
            <h3 className="text-lg font-bold text-ink-primary mb-1">
              What would you like to order?
            </h3>
            <p className="text-sm text-ink-secondary mb-6 max-w-sm">
              I'll find restaurants near you, pick the best option, and place a real order via Swiggy.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {QUICK_ACTIONS.map((action) => (
                <button
                  key={action.label}
                  onClick={() => handleQuickAction(action.query)}
                  className="chip"
                >
                  <action.icon className="w-3.5 h-3.5" />
                  {action.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((msg, i) => (
              <div
                key={i}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div className={`chat-bubble ${msg.role === 'user' ? 'chat-bubble-user' : 'chat-bubble-agent'}`}>
                  <p className="text-ink-primary">{msg.content}</p>
                  {msg.timestamp && (
                    <span className="text-[10px] text-ink-tertiary mt-1 block">{msg.timestamp}</span>
                  )}
                </div>
              </div>
            ))}

            {/* Typing indicator when processing */}
            {isProcessing && (
              <div className="flex justify-start">
                <div className="chat-bubble chat-bubble-agent">
                  <div className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-swiggy animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-swiggy animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-swiggy animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              </div>
            )}
          </>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="px-4 py-3 border-t border-white/[0.06]">
        <div className={`flex items-center gap-2 bg-void/60 rounded-xl px-4 py-2 border transition-colors ${isListening ? 'border-accent-purple/50 shadow-glow-purple' : 'border-white/[0.06] focus-within:border-swiggy/40'}`}>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={isListening ? 'Listening... Speak now' : isProcessing ? 'Agent is working...' : 'Order something delicious...'}
            disabled={isProcessing}
            className="flex-1 bg-transparent text-sm text-ink-primary placeholder:text-ink-tertiary outline-none disabled:opacity-50"
          />
          <button
            type="button"
            onClick={toggleListening}
            disabled={isProcessing}
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all ${
              isListening 
                ? 'bg-accent-purple/20 text-accent-purple animate-pulse' 
                : 'text-ink-tertiary hover:text-ink-primary hover:bg-white/[0.04]'
            } disabled:opacity-30`}
            title="Voice input"
          >
            <Mic className="w-4 h-4" />
          </button>
          <button
            type="submit"
            disabled={!input.trim() || isProcessing}
            className="w-8 h-8 rounded-lg bg-swiggy flex items-center justify-center text-white disabled:opacity-30 hover:bg-swiggy-light transition-colors"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
  );
};

export default ChatPanel;
