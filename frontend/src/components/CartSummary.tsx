import React from 'react';
import { motion } from 'framer-motion';
import {
  ShoppingCart,
  Store,
  Clock,
  Tag,
  Package,
  ExternalLink,
  Sparkles,
} from 'lucide-react';

interface CartItem {
  name: string;
  price: number;
  quantity: number;
}

interface CartSummaryProps {
  restaurant: string;
  deliveryTime: number;
  items: CartItem[];
  itemTotal: number;
  coupon: string | null;
  couponDiscount: number;
  deliveryFee: number;
  taxes: number;
  toPay: number;
  onNewOrder: () => void;
}

const CartSummary: React.FC<CartSummaryProps> = ({
  restaurant,
  deliveryTime,
  items,
  itemTotal,
  coupon,
  couponDiscount,
  deliveryFee,
  taxes,
  toPay,
  onNewOrder,
}) => {
  return (
    <div
      style={{
        width: '100%',
        maxWidth: 520,
        margin: '0 auto',
        padding: '32px 20px',
      }}
    >
      {/* ─── Success Banner ─── */}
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
          <ShoppingCart size={32} color="#FC8019" />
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
          Added to Swiggy Cart
        </h2>

        <p
          style={{
            fontSize: '0.8rem',
            color: 'var(--text-tertiary)',
            lineHeight: 1.5,
          }}
        >
          Open the Swiggy app to complete checkout
        </p>
      </motion.div>

      {/* ─── Restaurant Info ─── */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15, duration: 0.4 }}
        className="glass-panel"
        style={{
          padding: '16px 20px',
          marginBottom: 16,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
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
              {restaurant}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: 2 }}>
              <Clock size={11} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />
              Est. {deliveryTime} min delivery
            </div>
          </div>
        </div>
      </motion.div>

      {/* ─── Cart Items ─── */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25, duration: 0.4 }}
        className="glass-panel"
        style={{ padding: '20px', marginBottom: 16 }}
      >
        <div
          style={{
            fontSize: '0.7rem',
            fontFamily: "'JetBrains Mono', monospace",
            color: 'var(--text-tertiary)',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            marginBottom: 16,
          }}
        >
          Cart Items
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {items.map((item, i) => (
            <div
              key={i}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 6,
                    background: 'rgba(16, 185, 129, 0.1)',
                    border: '1px solid rgba(16, 185, 129, 0.25)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.65rem',
                    fontWeight: 700,
                    color: 'var(--accent-emerald)',
                  }}
                >
                  {item.quantity}×
                </div>
                <span
                  style={{
                    fontSize: '0.875rem',
                    fontWeight: 500,
                    color: 'var(--text-primary)',
                  }}
                >
                  {item.name}
                </span>
              </div>
              <span
                style={{
                  fontSize: '0.875rem',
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
      </motion.div>

      {/* ─── Bill Breakdown ─── */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35, duration: 0.4 }}
        className="glass-panel"
        style={{ padding: '20px', marginBottom: 24 }}
      >
        <div
          style={{
            fontSize: '0.7rem',
            fontFamily: "'JetBrains Mono', monospace",
            color: 'var(--text-tertiary)',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            marginBottom: 16,
          }}
        >
          Bill Details
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Item Total */}
          <BillRow label="Item Total" value={`₹${itemTotal.toFixed(0)}`} />

          {/* Coupon Discount */}
          {coupon && couponDiscount > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Tag size={12} color="#FC8019" />
                <span style={{ fontSize: '0.8rem', color: '#FC8019', fontWeight: 500 }}>
                  {coupon}
                </span>
              </div>
              <span
                style={{
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: '#FC8019',
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                −₹{couponDiscount.toFixed(0)}
              </span>
            </div>
          )}

          {/* Delivery Fee */}
          <BillRow
            label="Delivery Fee"
            value={deliveryFee > 0 ? `₹${deliveryFee.toFixed(0)}` : 'FREE'}
            valueColor={deliveryFee === 0 ? 'var(--accent-emerald)' : undefined}
          />

          {/* GST & Charges */}
          {taxes > 0 && (
            <BillRow label="GST & Charges" value={`₹${taxes.toFixed(0)}`} />
          )}

          {/* Divider */}
          <div
            style={{
              height: 1,
              background: 'rgba(255, 255, 255, 0.06)',
              margin: '4px 0',
            }}
          />

          {/* To Pay */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span
              style={{
                fontSize: '0.9rem',
                fontWeight: 700,
                color: 'var(--text-primary)',
              }}
            >
              To Pay
            </span>
            <span
              style={{
                fontSize: '1.25rem',
                fontWeight: 800,
                background: 'var(--gradient-swiggy)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
                fontFamily: "'JetBrains Mono', monospace",
              }}
            >
              ₹{toPay.toFixed(0)}
            </span>
          </div>
        </div>
      </motion.div>

      {/* ─── CTA Buttons ─── */}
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
            transition: 'all 0.2s ease',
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

/* ─── Helper ─── */
const BillRow: React.FC<{ label: string; value: string; valueColor?: string }> = ({
  label,
  value,
  valueColor,
}) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
    <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{label}</span>
    <span
      style={{
        fontSize: '0.8rem',
        fontWeight: 600,
        color: valueColor || 'var(--text-primary)',
        fontFamily: "'JetBrains Mono', monospace",
      }}
    >
      {value}
    </span>
  </div>
);

export default CartSummary;
