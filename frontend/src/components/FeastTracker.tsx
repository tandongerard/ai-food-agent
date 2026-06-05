import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  Store,
  Clock,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Sparkles,
  UtensilsCrossed,
  Timer,
} from 'lucide-react';

interface FeastTrackerOrder {
  restaurant: string;
  items: Array<{ name: string; quantity: number }>;
  eta: number;
  toPay: number;
  orderId: string | null;
  status: 'queued' | 'placing' | 'placed' | 'delivered' | 'failed';
  placementDelay: number;
}

interface FeastTrackerProps {
  orders: FeastTrackerOrder[];
  grandTotal: number;
  alignedEta: number;
  onNewOrder: () => void;
}

const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const config: Record<string, { bg: string; color: string; border: string; label: string }> = {
    queued: { bg: 'rgba(250, 204, 21, 0.08)', color: '#FACC15', border: 'rgba(250, 204, 21, 0.25)', label: 'Queued' },
    placing: { bg: 'rgba(99, 102, 241, 0.08)', color: '#818CF8', border: 'rgba(99, 102, 241, 0.25)', label: 'Placing...' },
    placed: { bg: 'rgba(16, 185, 129, 0.08)', color: '#10B981', border: 'rgba(16, 185, 129, 0.25)', label: 'Placed' },
    delivered: { bg: 'rgba(16, 185, 129, 0.12)', color: '#10B981', border: 'rgba(16, 185, 129, 0.3)', label: 'Delivered' },
    failed: { bg: 'rgba(239, 68, 68, 0.08)', color: '#EF4444', border: 'rgba(239, 68, 68, 0.25)', label: 'Failed' },
  };
  const c = config[status] || config.queued;
  return (
    <div
      style={{
        fontSize: '0.65rem',
        fontWeight: 700,
        color: c.color,
        background: c.bg,
        border: `1px solid ${c.border}`,
        borderRadius: 8,
        padding: '3px 10px',
        display: 'flex',
        alignItems: 'center',
        gap: 5,
        textTransform: 'uppercase',
        letterSpacing: '0.05em',
      }}
    >
      {status === 'placing' && <Loader2 size={10} className="animate-spin" />}
      {status === 'placed' && <CheckCircle2 size={10} />}
      {status === 'failed' && <AlertCircle size={10} />}
      {status === 'queued' && <Timer size={10} />}
      {c.label}
    </div>
  );
};

const CountdownTimer: React.FC<{ delayMin: number }> = ({ delayMin }) => {
  const [secondsLeft, setSecondsLeft] = useState(delayMin * 60);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => setSecondsLeft(s => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;

  return (
    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 600, color: '#FACC15', fontSize: '0.8rem' }}>
      Placing in {mins}:{secs.toString().padStart(2, '0')}
    </span>
  );
};

const FeastTracker: React.FC<FeastTrackerProps> = ({ orders, grandTotal, alignedEta, onNewOrder }) => {
  const arrivalTime = new Date(Date.now() + alignedEta * 60 * 1000);
  const arrivalStr = arrivalTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const allDone = orders.every(o => o.status === 'placed' || o.status === 'delivered' || o.status === 'failed');
  const placedCount = orders.filter(o => o.status === 'placed' || o.status === 'delivered').length;

  return (
    <div style={{ width: '100%', maxWidth: 560, margin: '0 auto', padding: '32px 20px' }}>
      {/* ─── Header ─── */}
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5, ease: [0.4, 0, 0.2, 1] }}
        style={{ textAlign: 'center', marginBottom: 32 }}
      >
        <div
          style={{
            width: 72,
            height: 72,
            borderRadius: '50%',
            background: allDone ? 'rgba(16, 185, 129, 0.12)' : 'rgba(252, 128, 25, 0.12)',
            border: `2px solid ${allDone ? 'rgba(16, 185, 129, 0.4)' : 'rgba(252, 128, 25, 0.4)'}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 20px',
            boxShadow: `0 0 30px ${allDone ? 'rgba(16, 185, 129, 0.2)' : 'rgba(252, 128, 25, 0.2)'}`,
          }}
        >
          {allDone ? <CheckCircle2 size={32} color="#10B981" /> : <UtensilsCrossed size={32} color="#FC8019" />}
        </div>

        <h2
          style={{
            fontSize: '1.4rem',
            fontWeight: 800,
            background: allDone
              ? 'linear-gradient(135deg, #10B981, #34D399)'
              : 'var(--gradient-swiggy)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            backgroundClip: 'text',
            marginBottom: 6,
          }}
        >
          {allDone ? `Feast Complete! ${placedCount}/${orders.length} Placed` : 'Feast In Progress'}
        </h2>

        <p style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)', lineHeight: 1.5 }}>
          {allDone
            ? `All orders target arrival by ~${arrivalStr}`
            : `All arriving by ~${arrivalStr} • ${placedCount}/${orders.length} placed`}
        </p>
      </motion.div>

      {/* ─── Order Cards ─── */}
      {orders.map((order, i) => (
        <motion.div
          key={i}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 + i * 0.1, duration: 0.4 }}
          className="glass-panel"
          style={{
            padding: '18px 20px',
            marginBottom: 12,
            opacity: order.status === 'queued' ? 0.7 : 1,
            transition: 'opacity 0.3s ease',
          }}
        >
          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 9,
                  background: order.status === 'placed'
                    ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.15), rgba(52, 211, 153, 0.15))'
                    : 'linear-gradient(135deg, rgba(252, 128, 25, 0.15), rgba(255, 82, 0, 0.15))',
                  border: `1px solid ${order.status === 'placed' ? 'rgba(16, 185, 129, 0.25)' : 'rgba(252, 128, 25, 0.25)'}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Store size={16} color={order.status === 'placed' ? '#10B981' : '#FC8019'} />
              </div>
              <div>
                <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  {order.restaurant}
                </div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', marginTop: 1 }}>
                  <Clock size={10} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 3 }} />
                  ETA: {order.eta} min
                  {order.placementDelay > 0 && order.status === 'queued' && ` • Delayed ${order.placementDelay}min`}
                </div>
              </div>
            </div>
            <StatusBadge status={order.status} />
          </div>

          {/* Status Detail */}
          {order.status === 'queued' && order.placementDelay > 0 && (
            <div
              style={{
                background: 'rgba(250, 204, 21, 0.06)',
                border: '1px solid rgba(250, 204, 21, 0.12)',
                borderRadius: 8,
                padding: '8px 12px',
                marginBottom: 10,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Timer size={14} color="#FACC15" />
              <CountdownTimer delayMin={order.placementDelay} />
            </div>
          )}

          {order.status === 'placed' && order.orderId && (
            <div
              style={{
                background: 'rgba(16, 185, 129, 0.06)',
                border: '1px solid rgba(16, 185, 129, 0.12)',
                borderRadius: 8,
                padding: '8px 12px',
                marginBottom: 10,
                fontSize: '0.75rem',
                color: '#10B981',
                fontFamily: "'JetBrains Mono', monospace",
              }}
            >
              Order #{order.orderId}
            </div>
          )}

          {/* Items */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {order.items.map((item, j) => (
              <span
                key={j}
                style={{
                  fontSize: '0.72rem',
                  color: 'var(--text-secondary)',
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(255, 255, 255, 0.06)',
                  borderRadius: 6,
                  padding: '3px 8px',
                }}
              >
                {item.quantity}× {item.name}
              </span>
            ))}
          </div>

          {/* Subtotal */}
          <div
            style={{
              marginTop: 10,
              paddingTop: 10,
              borderTop: '1px solid rgba(255, 255, 255, 0.06)',
              display: 'flex',
              justifyContent: 'flex-end',
            }}
          >
            <span
              style={{
                fontSize: '0.9rem',
                fontWeight: 700,
                color: '#FC8019',
                fontFamily: "'JetBrains Mono', monospace",
              }}
            >
              ₹{order.toPay.toFixed(0)}
            </span>
          </div>
        </motion.div>
      ))}

      {/* ─── Grand Total ─── */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 + orders.length * 0.1, duration: 0.4 }}
        className="glass-panel"
        style={{ padding: '20px', marginBottom: 24, textAlign: 'center' }}
      >
        <div
          style={{
            fontSize: '0.7rem',
            fontFamily: "'JetBrains Mono', monospace",
            color: 'var(--text-tertiary)',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            marginBottom: 8,
          }}
        >
          Grand Total — {orders.length} Orders
        </div>
        <div
          style={{
            fontSize: '2rem',
            fontWeight: 800,
            background: 'var(--gradient-swiggy)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            backgroundClip: 'text',
            fontFamily: "'JetBrains Mono', monospace",
          }}
        >
          ₹{grandTotal.toFixed(0)}
        </div>
      </motion.div>

      {/* ─── New Order Button ─── */}
      {allDone && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5 }}
          style={{ textAlign: 'center' }}
        >
          <button
            className="btn-primary"
            onClick={onNewOrder}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '12px 28px',
              fontSize: '0.85rem',
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              color: 'var(--text-secondary)',
            }}
          >
            <Sparkles size={14} />
            New Order
          </button>
        </motion.div>
      )}
    </div>
  );
};

export default FeastTracker;
