import React, { useState, useRef, useEffect } from 'react';
import { Send, Mic, ArrowRight } from 'lucide-react';

interface HeroInputProps {
  onSend: (message: string, domain: 'food' | 'instamart') => void;
  isActive: boolean;
}

const FOOD_SUGGESTIONS = [
  'Order a cappuccino from Third Wave Coffee',
  'Get me a healthy lunch under ₹500',
  'Chicken biryani to my home address',
];

const INSTAMART_SUGGESTIONS = [
  'Get 2 packets of Nandini milk and some bread',
  'Order some fresh bananas and apples',
  'I need some chips and coke for a party',
];

const HeroInput: React.FC<HeroInputProps> = ({ onSend, isActive }) => {
  const [domain, setDomain] = useState<'food' | 'instamart'>('food');
  const [input, setInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [placeholder, setPlaceholder] = useState('');
  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Speech recognition
  const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const recognitionRef = useRef<any>(null);
  const silenceTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const inputValueRef = useRef('');

  useEffect(() => {
    inputValueRef.current = input;
    if (inputRef.current) {
      if (input === '') {
        inputRef.current.style.height = 'auto';
      } else {
        inputRef.current.style.height = 'auto';
        inputRef.current.style.height = `${Math.min(inputRef.current.scrollHeight, 200)}px`;
      }
    }
  }, [input]);

  useEffect(() => {
    if (!SpeechRecognition) return;
    recognitionRef.current = new SpeechRecognition();
    recognitionRef.current.continuous = true;
    recognitionRef.current.interimResults = true;

    const autoSend = () => {
      const text = inputValueRef.current.trim();
      if (text) onSend(text, domain);
      recognitionRef.current?.stop();
      setIsListening(false);
      setInput('');
      inputValueRef.current = '';
    };

    recognitionRef.current.onresult = (event: any) => {
      let final = '', interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) final += event.results[i][0].transcript;
        else interim += event.results[i][0].transcript;
      }
      const text = final || interim;
      if (text) setInput(text);
      if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
      silenceTimeoutRef.current = setTimeout(autoSend, 6000);
    };

    recognitionRef.current.onerror = () => setIsListening(false);
    recognitionRef.current.onend = () => {
      setIsListening(false);
      if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
    };

    return () => { if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current); };
  }, [SpeechRecognition, onSend, domain]);

  // Animated placeholder
  useEffect(() => {
    if (isActive || input) return;
    const suggestions = domain === 'food' ? FOOD_SUGGESTIONS : INSTAMART_SUGGESTIONS;
    const target = suggestions[placeholderIdx % suggestions.length];
    let charIdx = 0;
    setPlaceholder('');
    const typeTimer = setInterval(() => {
      if (charIdx <= target.length) {
        setPlaceholder(target.slice(0, charIdx));
        charIdx++;
      } else {
        clearInterval(typeTimer);
        setTimeout(() => setPlaceholderIdx((prev) => (prev + 1) % suggestions.length), 2000);
      }
    }, 50);
    return () => clearInterval(typeTimer);
  }, [placeholderIdx, isActive, input, domain]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    if (isListening) { recognitionRef.current?.stop(); setIsListening(false); }
    if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
    onSend(input.trim(), domain);
    setInput('');
  };

  const toggleListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);
    } else if (recognitionRef.current) {
      setInput('');
      inputValueRef.current = '';
      recognitionRef.current.start();
      setIsListening(true);
      silenceTimeoutRef.current = setTimeout(() => {
        const text = inputValueRef.current.trim();
        if (text) onSend(text, domain);
        recognitionRef.current?.stop();
        setIsListening(false);
        setInput('');
      }, 6000);
    }
  };

  if (isActive) return null;

  return (
    <div className="flex flex-col items-center justify-center min-h-[80vh] px-6 animate-fade-in">
      {/* Logo */}
      <div className="mb-8 text-center">
        <h1 className="text-6xl sm:text-7xl font-black tracking-tight mb-3">
          <span className="gradient-text">Meal</span>
          <span className="text-ink-primary">OS</span>
        </h1>
        <p className="text-lg text-ink-secondary font-light tracking-wide">
          One prompt. Real food.
        </p>
      </div>

      {/* Powered by badges */}
      <div className="flex items-center gap-3 mb-10 text-ink-tertiary text-xs font-medium tracking-wide">
        <span>Powered by</span>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-white/[0.06] bg-white/[0.02]">
          <img 
            src="https://cdn.worldvectorlogo.com/logos/swiggy-1.svg" 
            alt="Swiggy" 
            className="h-4"
          />
          <span className="font-mono text-[10px] tracking-wider text-swiggy-light">MCP</span>
        </div>
        <span className="text-[10px]">×</span>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-white/[0.06] bg-white/[0.02]">
          <img 
            src="https://upload.wikimedia.org/wikipedia/commons/c/c1/Google_%22G%22_logo.svg" 
            alt="Google" 
            className="h-3.5"
          />
          <span className="font-mono text-[10px] tracking-wider">AP2</span>
        </div>
      </div>

      {/* Domain Toggle */}
      <div className="mb-6 flex p-1 rounded-2xl bg-white/[0.02] border border-white/[0.06]">
        <button
          onClick={() => setDomain('food')}
          className={`px-6 py-2 rounded-xl text-sm font-semibold transition-all duration-300 ${
            domain === 'food'
              ? 'bg-swiggy text-white shadow-lg'
              : 'text-ink-tertiary hover:text-ink-secondary'
          }`}
        >
          Food
        </button>
        <button
          onClick={() => setDomain('instamart')}
          className={`px-6 py-2 rounded-xl text-sm font-semibold transition-all duration-300 ${
            domain === 'instamart'
              ? 'bg-gradient-to-r from-pink-500 to-orange-500 text-white shadow-lg'
              : 'text-ink-tertiary hover:text-ink-secondary'
          }`}
        >
          Instamart
        </button>
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="w-full max-w-2xl">
        <div className={`flex items-center gap-4 rounded-3xl px-6 py-5 transition-all duration-300 ${
          isListening
            ? 'bg-accent-purple/5 border-2 border-accent-purple/40 shadow-glow-purple'
            : 'bg-panel/80 border-2 border-white/[0.06] focus-within:border-swiggy/30 focus-within:shadow-glow-swiggy'
        }`}>
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (input.trim()) handleSubmit(e as any);
              }
            }}
            rows={1}
            placeholder={isListening ? '🎙 Listening...' : (placeholder || 'What are you craving?')}
            className="flex-1 bg-transparent text-xl sm:text-2xl text-ink-primary placeholder:text-ink-tertiary outline-none resize-none overflow-y-auto max-h-[200px] leading-relaxed self-center"
          />
          <button
            type="button"
            onClick={toggleListening}
            className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all flex-shrink-0 ${
              isListening
                ? 'bg-accent-purple text-white animate-pulse'
                : 'text-ink-tertiary hover:text-ink-primary hover:bg-white/[0.04]'
            }`}
          >
            <Mic className="w-6 h-6" />
          </button>
          <button
            type="submit"
            disabled={!input.trim()}
            className="w-12 h-12 rounded-2xl bg-gradient-to-r from-swiggy to-swiggy-light flex items-center justify-center text-white disabled:opacity-20 hover:scale-105 transition-all flex-shrink-0"
          >
            <ArrowRight className="w-6 h-6" />
          </button>
        </div>
      </form>

      {/* Suggestion chips */}
      <div className="flex flex-wrap justify-center gap-2 mt-6">
        {(domain === 'food' ? FOOD_SUGGESTIONS : INSTAMART_SUGGESTIONS).map((s) => (
          <button
            key={s}
            onClick={() => onSend(s, domain)}
            className="text-xs text-ink-tertiary hover:text-swiggy-light px-3 py-1.5 rounded-full border border-white/[0.04] hover:border-swiggy/20 transition-all"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
};

export default HeroInput;
