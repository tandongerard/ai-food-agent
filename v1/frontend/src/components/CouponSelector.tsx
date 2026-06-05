import React, { useState } from 'react';
import { Tag, CheckCircle2, Loader2, X, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface Coupon {
  code: string;
  title: string;
  description: string;
  discount: string;
  minOrder?: string;
  isApplicable: boolean;
}

interface CouponSelectorProps {
  isOpen: boolean;
  coupons: Coupon[];
  onApply: (code: string) => void;
  onSkip: () => void;
  isApplying?: boolean;
  appliedResult?: { success: boolean; message: string } | null;
}

const CouponSelector: React.FC<CouponSelectorProps> = ({
  isOpen,
  coupons,
  onApply,
  onSkip,
  isApplying = false,
  appliedResult = null,
}) => {
  const [selectedCode, setSelectedCode] = useState<string | null>(null);

  if (!isOpen) return null;

  const applicableCoupons = coupons.filter(c => c.isApplicable);

  return (
    <AnimatePresence>
      <motion.div
        className="modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        <motion.div
          className="modal-card"
          initial={{ opacity: 0, y: 24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.96 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          style={{ maxWidth: 480, width: '100%' }}
        >
          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
            <div style={{
              width: 48, height: 48, borderRadius: 12,
              background: 'linear-gradient(135deg, #f59e0b, #f97316)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <Tag style={{ width: 24, height: 24, color: 'white' }} />
            </div>
            <div>
              <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f1f5f9', margin: 0 }}>Available Coupons</h2>
              <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', margin: 0, fontFamily: 'JetBrains Mono, monospace' }}>
                {applicableCoupons.length} of {coupons.length} applicable
              </p>
            </div>
          </div>

          {/* Applied result banner */}
          {appliedResult && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              style={{
                padding: '10px 14px',
                borderRadius: 10,
                marginBottom: 16,
                background: appliedResult.success ? 'rgba(16,185,129,0.1)' : 'rgba(244,63,94,0.1)',
                border: `1px solid ${appliedResult.success ? 'rgba(16,185,129,0.2)' : 'rgba(244,63,94,0.2)'}`,
                display: 'flex', alignItems: 'center', gap: 8,
              }}
            >
              {appliedResult.success ? (
                <CheckCircle2 style={{ width: 16, height: 16, color: '#10b981', flexShrink: 0 }} />
              ) : (
                <X style={{ width: 16, height: 16, color: '#f43f5e', flexShrink: 0 }} />
              )}
              <span style={{
                fontSize: 12, color: appliedResult.success ? '#10b981' : '#f43f5e',
              }}>
                {appliedResult.message}
              </span>
            </motion.div>
          )}

          {/* Coupon list */}
          <div style={{ maxHeight: 380, overflowY: 'auto', marginBottom: 16 }}>
            {coupons.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center' }}>
                <Tag style={{ width: 32, height: 32, color: 'rgba(255,255,255,0.15)', margin: '0 auto 12px' }} />
                <p style={{ color: 'rgba(255,255,255,0.3)', fontSize: 13 }}>No coupons available</p>
              </div>
            ) : (
              coupons.map((coupon, i) => {
                const isFirst = i === 0 && coupon.isApplicable;
                const isSelected = selectedCode === coupon.code;

                return (
                  <motion.div
                    key={coupon.code}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.05 }}
                    style={{
                      background: 'rgba(255,255,255,0.02)',
                      border: `1px solid ${isFirst ? 'rgba(245,158,11,0.3)' : 'rgba(255,255,255,0.04)'}`,
                      borderRadius: 12,
                      padding: 14,
                      marginBottom: 8,
                      opacity: coupon.isApplicable ? 1 : 0.4,
                      position: 'relative' as const,
                    }}
                  >
                    {isFirst && (
                      <div style={{
                        position: 'absolute' as const, top: -1, right: 12,
                        background: 'linear-gradient(135deg, #f59e0b, #f97316)',
                        color: 'white', fontSize: 9, fontWeight: 700,
                        padding: '2px 8px', borderRadius: '0 0 6px 6px',
                        textTransform: 'uppercase' as const, letterSpacing: '0.05em',
                        display: 'flex', alignItems: 'center', gap: 4,
                      }}>
                        <Sparkles style={{ width: 10, height: 10 }} /> Recommended
                      </div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                      <div style={{ flex: 1 }}>
                        {/* Code badge */}
                        <span style={{
                          display: 'inline-block',
                          fontFamily: 'JetBrains Mono, monospace',
                          fontSize: 12, fontWeight: 700,
                          color: '#f59e0b',
                          background: 'rgba(245,158,11,0.08)',
                          border: '1px dashed rgba(245,158,11,0.3)',
                          padding: '3px 8px', borderRadius: 6,
                          textTransform: 'uppercase' as const,
                          letterSpacing: '0.05em',
                          marginBottom: 6,
                        }}>
                          {coupon.code}
                        </span>

                        {/* Title */}
                        <p style={{ fontSize: 13, fontWeight: 600, color: '#f1f5f9', margin: '6px 0 2px' }}>
                          {coupon.title}
                        </p>

                        {/* Discount */}
                        {coupon.discount && (
                          <span style={{ fontSize: 14, fontWeight: 800, color: '#10b981' }}>
                            {coupon.discount}
                          </span>
                        )}

                        {/* Min order */}
                        {coupon.minOrder && (
                          <p style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', margin: '4px 0 0' }}>
                            {coupon.minOrder}
                          </p>
                        )}

                        {!coupon.isApplicable && (
                          <span style={{
                            display: 'inline-block', marginTop: 4,
                            fontSize: 9, color: '#f43f5e',
                            background: 'rgba(244,63,94,0.1)',
                            padding: '2px 6px', borderRadius: 4,
                          }}>
                            Not applicable
                          </span>
                        )}
                      </div>

                      {/* Apply button */}
                      {coupon.isApplicable && (
                        <button
                          onClick={() => { setSelectedCode(coupon.code); onApply(coupon.code); }}
                          disabled={isApplying}
                          style={{
                            padding: '8px 16px',
                            background: isApplying && isSelected ? 'rgba(255,255,255,0.05)' : 'linear-gradient(135deg, #f59e0b, #f97316)',
                            border: 'none',
                            borderRadius: 8,
                            color: 'white',
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: isApplying ? 'not-allowed' : 'pointer',
                            opacity: isApplying && !isSelected ? 0.5 : 1,
                            display: 'flex', alignItems: 'center', gap: 6,
                            whiteSpace: 'nowrap' as const,
                          }}
                        >
                          {isApplying && isSelected ? (
                            <Loader2 style={{ width: 14, height: 14, animation: 'spin 1s linear infinite' }} />
                          ) : (
                            'Apply'
                          )}
                        </button>
                      )}
                    </div>
                  </motion.div>
                );
              })
            )}
          </div>

          {/* Skip button */}
          <button
            onClick={onSkip}
            disabled={isApplying}
            style={{
              width: '100%',
              padding: '12px',
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.06)',
              borderRadius: 10,
              color: 'rgba(255,255,255,0.5)',
              fontSize: 13,
              fontWeight: 500,
              cursor: isApplying ? 'not-allowed' : 'pointer',
              transition: 'all 0.2s',
            }}
          >
            Skip — No Coupon
          </button>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

export default CouponSelector;
