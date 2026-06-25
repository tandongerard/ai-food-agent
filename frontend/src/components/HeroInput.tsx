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

  // Speech recognition
  const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const recognitionRef = useRef<any>(null);
  const silenceTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const inputValueRef = useRef('');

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

  // If active, we hide the big welcome elements, but keep the input at the bottom (or the parent hides HeroInput entirely depending on App logic)
  if (isActive) return null;

  return (
    <div className="flex flex-col h-full items-center justify-center px-4 animate-fade-in relative w-full max-w-3xl mx-auto">
      {/* Welcome Logo / Text (only visible when idle) */}
      <div className="flex-1 flex flex-col items-center justify-center w-full">
        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight mb-3">
          <span className="gradient-text">Meal</span>
          <span className="text-ink-primary">OS</span>
        </h1>
        <p className="text-on-surface-variant font-medium tracking-wide mb-6">
          Tell MealOS what you're craving.
        </p>

        {/* Powered by badges */}
        <div className="flex items-center gap-3 mb-6 text-ink-tertiary text-xs font-medium tracking-wide">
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
                : 'text-on-surface-variant hover:text-white'
            }`}
          >
            Food Delivery
          </button>
          <button
            onClick={() => setDomain('instamart')}
            className={`px-6 py-2 rounded-xl text-sm font-semibold transition-all duration-300 ${
              domain === 'instamart'
                ? 'bg-gradient-to-r from-pink-500 to-orange-500 text-white shadow-lg'
                : 'text-on-surface-variant hover:text-white'
            }`}
          >
            Instamart
          </button>
        </div>

        {/* Suggestion chips */}
        <div className="flex flex-wrap justify-center gap-2 mb-8">
          {(domain === 'food' ? FOOD_SUGGESTIONS : INSTAMART_SUGGESTIONS).map((s) => (
            <button
              key={s}
              onClick={() => onSend(s, domain)}
              className="text-[11px] text-on-surface-variant hover:text-primary px-3 py-1.5 rounded-full border border-white/[0.04] hover:border-primary/30 transition-all bg-white/[0.02]"
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Input Form at bottom */}
      <div className="w-full relative mt-auto mb-4">
        <form onSubmit={handleSubmit} className="glass-panel rounded-full p-2 flex items-center gap-4 focus-within:border-swiggy transition-all group shadow-lg">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="bg-transparent border-none focus:ring-0 focus:outline-none flex-1 px-6 text-on-surface placeholder:text-on-surface-variant/50 text-sm"
            placeholder={isListening ? '🎙 Listening...' : (placeholder || 'What are you craving?')}
          />
          <button
            type="button"
            onClick={toggleListening}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
              isListening ? 'bg-swiggy text-white animate-pulse' : 'bg-white/5 text-primary hover:bg-white/10'
            }`}
          >
            <Mic className="w-4 h-4" />
          </button>
          <button
            type="submit"
            disabled={!input.trim()}
            className="px-6 py-2 h-10 rounded-full user-bubble text-white font-medium text-sm hover:scale-105 active:scale-95 transition-all disabled:opacity-50 disabled:hover:scale-100"
          >
            Send
          </button>
        </form>
        {/* Subtle shimmer line */}
        <div className="absolute -bottom-px left-1/2 -translate-x-1/2 w-3/5 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent"></div>
      </div>
    </div>
  );
};

export default HeroInput;
