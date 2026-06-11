import React from 'react';
import { motion } from 'framer-motion';
import {
  Store,
  Clock,
  Tag,
  ExternalLink,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';

interface FeastCartItem {
  name: string;
  price: number;
  quantity: number;
}

interface FeastOrderData {
  restaurant: string;
  restaurantId: string;
  deliveryTime: number;
  items: FeastCartItem[];
  itemTotal: number;
  deliveryFee: number;
  taxes: number;
  toPay: number;
  coupon?: string | null;
  couponDiscount?: number;
}

interface FeastSummaryProps {
  orders: FeastOrderData[];
  grandTotal: number;
  onNewOrder: () => void;
}

const BillRow: React.FC<{ label: string; value: string; valueColor?: string }> = ({
  label,
  value,
  valueColor,
}) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
    <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{label}</span>
    <span
      style={{
        fontSize: '0.78rem',
        fontWeight: 600,
        color: valueColor || 'var(--text-primary)',
        fontFamily: "'JetBrains Mono', monospace",
      }}
    >
      {value}
    </span>
  </div>
);

const FeastSummary: React.FC<FeastSummaryProps> = ({ orders, grandTotal, onNewOrder }) => {
  return (
    <div style={{ width: '100%', maxWidth: 560, margin: '0 auto', padding: '32px 20px' }}>
      {/* ─── Feast Banner ─── */}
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
            background: 'rgba(252, 128, 25, 0.12)',
            border: '2px solid rgba(252, 128, 25, 0.4)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 20px',
            boxShadow: '0 0 30px rgba(252, 128, 25, 0.2), 0 0 80px rgba(252, 128, 25, 0.08)',
          }}
        >
          <UtensilsCrossed size={32} color="#FC8019" />
        </div>

        <h2
          style={{
            fontSize: '1.4rem',
            fontWeight: 800,
            background: 'var(--gradient-swiggy)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            backgroundClip: 'text',
            marginBottom: 6,
          }}
        >
          Feast Cart — {orders.length} Restaurants
        </h2>

        <p style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)', lineHeight: 1.5 }}>
          Open the Swiggy app to checkout each restaurant
        </p>
      </motion.div>

      {/* ─── Restaurant Cards ─── */}
      {orders.map((order, i) => (
        <motion.div
          key={i}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 + i * 0.12, duration: 0.4 }}
          className="glass-panel"
          style={{ padding: '20px', marginBottom: 16 }}
        >
          {/* Restaurant Header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  background: 'linear-gradient(135deg, rgba(252, 128, 25, 0.15), rgba(255, 82, 0, 0.15))',
                  border: '1px solid rgba(252, 128, 25, 0.25)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Store size={18} color="#FC8019" />
              </div>
              <div>
                <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  {order.restaurant}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', marginTop: 2 }}>
                  <Clock size={11} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />
                  Est. {order.deliveryTime} min
                </div>
              </div>
            </div>
            <div
              style={{
                fontSize: '0.7rem',
                fontWeight: 600,
                color: '#FC8019',
                background: 'rgba(252, 128, 25, 0.1)',
                border: '1px solid rgba(252, 128, 25, 0.2)',
                borderRadius: 8,
                padding: '4px 10px',
              }}
            >
              #{i + 1}
            </div>
          </div>

          {/* Items */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
            {order.items.map((item, j) => (
              <div key={j} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 5,
                      background: 'rgba(16, 185, 129, 0.1)',
                      border: '1px solid rgba(16, 185, 129, 0.25)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.6rem',
                      fontWeight: 700,
                      color: 'var(--accent-emerald)',
                    }}
                  >
                    {item.quantity}×
                  </div>
                  <span style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--text-primary)' }}>
                    {item.name}
                  </span>
                </div>
                <span
                  style={{
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                    fontFamily: "'JetBrains Mono', monospace",
                  }}
                >
                  ₹{(item.price * item.quantity).toFixed(0)}
                </span>
              </div>
            ))}
          </div>

          {/* Bill Breakdown */}
          <div
            style={{
              borderTop: '1px solid rgba(255, 255, 255, 0.06)',
              paddingTop: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div
              style={{
                fontSize: '0.65rem',
                fontFamily: "'JetBrains Mono', monospace",
                color: 'var(--text-tertiary)',
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                marginBottom: 10,
              }}
            >
              Bill Details
            </div>
            <BillRow label="Item Total" value={`₹${order.itemTotal.toFixed(0)}`} />
            {order.coupon && (order.couponDiscount || 0) > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Tag size={11} color="#FC8019" />
                  <span style={{ fontSize: '0.75rem', color: '#FC8019', fontWeight: 500 }}>{order.coupon}</span>
                </div>
                <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#FC8019', fontFamily: "'JetBrains Mono', monospace" }}>
                  −₹{(order.couponDiscount || 0).toFixed(0)}
                </span>
              </div>
            )}
            <BillRow
              label="Delivery Fee"
              value={order.deliveryFee > 0 ? `₹${order.deliveryFee.toFixed(0)}` : 'FREE'}
              valueColor={order.deliveryFee === 0 ? 'var(--accent-emerald)' : undefined}
            />
            {order.taxes > 0 && <BillRow label="GST & Charges" value={`₹${order.taxes.toFixed(0)}`} />}
            <div style={{ height: 1, background: 'rgba(255, 255, 255, 0.06)', margin: '2px 0' }} />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)' }}>To Pay</span>
              <span
                style={{
                  fontSize: '1rem',
                  fontWeight: 800,
                  color: '#FC8019',
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                ₹{order.toPay.toFixed(0)}
              </span>
            </div>
          </div>
        </motion.div>
      ))}

      {/* ─── Grand Total ─── */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 + orders.length * 0.12, duration: 0.4 }}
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

      {/* ─── CTAs ─── */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5, duration: 0.4 }}
        style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}
      >
        <a
          href="https://www.swiggy.com/cart"
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            width: '100%',
            padding: '14px 24px',
            fontSize: '0.9rem',
            fontWeight: 700,
            color: '#fff',
            background: 'linear-gradient(135deg, #FC8019, #FF5200)',
            borderRadius: 14,
            border: 'none',
            cursor: 'pointer',
            textDecoration: 'none',
            boxShadow: '0 4px 20px rgba(252, 128, 25, 0.3), 0 0 40px rgba(252, 128, 25, 0.1)',
          }}
        >
          <ExternalLink size={16} />
          Open Swiggy to Checkout
        </a>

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
    </div>
  );
};

export default FeastSummary;
