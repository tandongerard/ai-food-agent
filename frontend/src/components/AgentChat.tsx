import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  MessageCircle,
  Send,
  ChevronDown,
  ChevronUp,
  Bot,
  User,
} from 'lucide-react';

/* ─── Types ─────────────────────────────────────────── */

interface AgentChatProps {
  orderId: string;
  isVisible: boolean;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'agent';
  content: string;
  timestamp: string;
}

/* ─── Quick‑action chips ────────────────────────────── */

const QUICK_CHIPS = ['How long?', 'Where is my food?', 'Rider details'] as const;

/* ─── Helpers ───────────────────────────────────────── */

const fmtTime = () =>
  new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

const uid = () => Math.random().toString(36).slice(2, 10);

/* ─── Typing indicator (3 bouncing dots) ────────────── */

const TypingIndicator: React.FC = () => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 4,
      padding: '12px 16px',
      background: 'var(--bg-elevated)',
      border: '1px solid var(--border-subtle)',
      borderRadius: 'var(--radius-lg)',
      borderBottomLeftRadius: 4,
      alignSelf: 'flex-start',
      maxWidth: '85%',
    }}
  >
    {[0, 1, 2].map((i) => (
      <span
        key={i}
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          background: 'var(--accent-swiggy)',
          animation: 'bounce 1.4s ease-in-out infinite',
          animationDelay: `${i * 160}ms`,
        }}
      />
    ))}
  </div>
);

/* ─── Component ─────────────────────────────────────── */

const AgentChat: React.FC<AgentChatProps> = ({ orderId, isVisible }) => {
  const [collapsed, setCollapsed] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  /* Auto‑scroll on new messages */
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  /* Send message handler */
  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || isLoading) return;

      const userMsg: ChatMessage = {
        id: uid(),
        role: 'user',
        content: trimmed,
        timestamp: fmtTime(),
      };

      setMessages((prev) => [...prev, userMsg]);
      setInput('');
      setIsLoading(true);

      try {
        const res = await fetch('/api/agent-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId, message: trimmed }),
        });
        const data: { response: string } = await res.json();

        const agentMsg: ChatMessage = {
          id: uid(),
          role: 'agent',
          content: data.response,
          timestamp: fmtTime(),
        };
        setMessages((prev) => [...prev, agentMsg]);
      } catch {
        const errMsg: ChatMessage = {
          id: uid(),
          role: 'agent',
          content: 'Sorry, I could not reach the server. Please try again.',
          timestamp: fmtTime(),
        };
        setMessages((prev) => [...prev, errMsg]);
      } finally {
        setIsLoading(false);
      }
    },
    [isLoading, orderId],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  if (!isVisible) return null;

  /* ─── Render ─────────────────────────────────────── */

  return (
    <motion.div
      className="glass-panel"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 20 }}
      transition={{ duration: 0.35, ease: [0.4, 0, 0.2, 1] }}
      style={{
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        width: '100%',
      }}
    >
      {/* ── Header ──────────────────────────────────── */}
      <button
        onClick={() => setCollapsed((c) => !c)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 16px',
          background: 'none',
          border: 'none',
          borderBottom: collapsed
            ? 'none'
            : '1px solid var(--border-subtle)',
          cursor: 'pointer',
          width: '100%',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <MessageCircle
            size={16}
            style={{ color: 'var(--accent-swiggy)' }}
          />
          <span
            style={{
              fontSize: '0.85rem',
              fontWeight: 600,
              color: 'var(--text-primary)',
            }}
          >
            Ask Agent
          </span>
        </div>

        {collapsed ? (
          <ChevronUp size={16} style={{ color: 'var(--text-secondary)' }} />
        ) : (
          <ChevronDown size={16} style={{ color: 'var(--text-secondary)' }} />
        )}
      </button>

      {/* ── Collapsible body ────────────────────────── */}
      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            key="chat-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
            style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
          >
            {/* ── Chat area ──────────────────────────── */}
            <div
              ref={scrollRef}
              style={{
                maxHeight: 250,
                overflowY: 'auto',
                padding: '12px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              {messages.length === 0 && !isLoading && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '24px 0',
                    gap: 6,
                  }}
                >
                  <Bot
                    size={28}
                    style={{ color: 'var(--text-tertiary)', marginBottom: 4 }}
                  />
                  <span
                    style={{
                      fontSize: '0.8rem',
                      color: 'var(--text-tertiary)',
                    }}
                  >
                    Ask anything about your order
                  </span>
                </div>
              )}

              <AnimatePresence initial={false}>
                {messages.map((msg) => {
                  const isUser = msg.role === 'user';

                  return (
                    <motion.div
                      key={msg.id}
                      initial={{ opacity: 0, y: 10, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
                      style={{
                        display: 'flex',
                        justifyContent: isUser ? 'flex-end' : 'flex-start',
                        alignItems: 'flex-end',
                        gap: 6,
                      }}
                    >
                      {/* Agent avatar */}
                      {!isUser && (
                        <div
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: '50%',
                            background: 'rgba(255,255,255,0.06)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <Bot size={12} style={{ color: 'var(--accent-swiggy)' }} />
                        </div>
                      )}

                      {/* Bubble */}
                      <div
                        style={{
                          maxWidth: '85%',
                          padding: '10px 14px',
                          borderRadius: 'var(--radius-lg)',
                          borderBottomRightRadius: isUser ? 4 : undefined,
                          borderBottomLeftRadius: !isUser ? 4 : undefined,
                          background: isUser
                            ? '#fc8019'
                            : 'rgba(255,255,255,0.05)',
                          border: isUser
                            ? 'none'
                            : '1px solid var(--border-subtle)',
                          color: isUser ? '#ffffff' : 'var(--text-primary)',
                          fontSize: '0.825rem',
                          lineHeight: 1.5,
                        }}
                      >
                        <span>{msg.content}</span>
                        <span
                          className="font-mono"
                          style={{
                            display: 'block',
                            fontSize: '0.6rem',
                            marginTop: 4,
                            opacity: 0.55,
                            color: isUser ? 'rgba(255,255,255,0.7)' : 'var(--text-tertiary)',
                          }}
                        >
                          {msg.timestamp}
                        </span>
                      </div>

                      {/* User avatar */}
                      {isUser && (
                        <div
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: '50%',
                            background: 'rgba(252,128,25,0.2)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <User size={12} style={{ color: '#fc8019' }} />
                        </div>
                      )}
                    </motion.div>
                  );
                })}
              </AnimatePresence>

              {/* Typing indicator */}
              {isLoading && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  style={{ display: 'flex', alignItems: 'flex-end', gap: 6 }}
                >
                  <div
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      background: 'rgba(255,255,255,0.06)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Bot size={12} style={{ color: 'var(--accent-swiggy)' }} />
                  </div>
                  <TypingIndicator />
                </motion.div>
              )}
            </div>

            {/* ── Quick‑action chips ────────────────── */}
            <div
              style={{
                display: 'flex',
                gap: 6,
                padding: '0 16px 8px',
                flexWrap: 'wrap',
              }}
            >
              {QUICK_CHIPS.map((label) => (
                <button
                  key={label}
                  className="chip"
                  disabled={isLoading}
                  onClick={() => sendMessage(label)}
                  style={{
                    opacity: isLoading ? 0.4 : 1,
                    pointerEvents: isLoading ? 'none' : 'auto',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* ── Input area ────────────────────────── */}
            <form
              onSubmit={handleSubmit}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 12px 12px',
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about your order..."
                disabled={isLoading}
                style={{
                  flex: 1,
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  padding: '8px 12px',
                  fontSize: '0.825rem',
                  color: 'var(--text-primary)',
                  outline: 'none',
                  transition: 'border-color var(--duration-normal) var(--ease-smooth)',
                  opacity: isLoading ? 0.5 : 1,
                }}
                onFocus={(e) => {
                  e.currentTarget.style.borderColor = 'var(--accent-swiggy)';
                }}
                onBlur={(e) => {
                  e.currentTarget.style.borderColor = 'var(--border-subtle)';
                }}
              />

              <button
                type="submit"
                disabled={!input.trim() || isLoading}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 'var(--radius-md)',
                  background:
                    !input.trim() || isLoading
                      ? 'rgba(255,255,255,0.04)'
                      : 'var(--accent-swiggy)',
                  border: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor:
                    !input.trim() || isLoading ? 'not-allowed' : 'pointer',
                  transition: 'all var(--duration-normal) var(--ease-smooth)',
                  opacity: !input.trim() || isLoading ? 0.35 : 1,
                  flexShrink: 0,
                }}
              >
                <Send
                  size={14}
                  style={{
                    color:
                      !input.trim() || isLoading
                        ? 'var(--text-tertiary)'
                        : '#ffffff',
                  }}
                />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Inline keyframes for the bounce dots */}
      <style>{`
        @keyframes bounce {
          0%, 80%, 100% { transform: translateY(0); }
          40% { transform: translateY(-6px); }
        }
      `}</style>
    </motion.div>
  );
};

export default AgentChat;
