import React from 'react';
import { Shield, CheckCircle2, Loader2, CreditCard, User, Store, Package } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

export interface InstamartItemAP2 {
  itemId?: string;
  name: string;
  price: number;
  quantity: number;
}

interface InstamartAP2ModalProps {
  isOpen: boolean;
  merchant: string;
  items?: InstamartItemAP2[];
  subtotal?: number;
  deliveryFee?: number;
  taxes?: number;
  handlingFee?: number;
  smallCartFee?: number;
  toPay?: number;
  deliveryTime: number;
  coupon?: string | null;
  discount?: number;
  paymentMethod?: string;
  onApprove: () => void;
  onDecline: () => void;
  isApproving?: boolean;
  verificationSteps?: { label: string; status: 'waiting' | 'processing' | 'success' }[];
}

const InstamartAP2Modal: React.FC<InstamartAP2ModalProps> = ({
  isOpen,
  merchant,
  items = [],
  subtotal = 0,
  deliveryFee = 0,
  taxes = 0,
  handlingFee = 0,
  smallCartFee = 0,
  toPay = 0,
  deliveryTime,
  coupon,
  discount = 0,
  paymentMethod,
  onApprove,
  onDecline,
  isApproving = false,
  verificationSteps = [],
}) => {
  if (!isOpen) return null;

  const finalAmount = toPay || (subtotal - discount + deliveryFee + taxes + handlingFee + smallCartFee);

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
        >
          {/* AP2 Header */}
          <div className="flex items-center gap-3 mb-4 flex-shrink-0">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-pink-500 to-orange-500 flex items-center justify-center">
              <Shield className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-ink-primary">AP2 Authorization</h2>
              <p className="text-xs text-ink-secondary font-mono">Agent Payments Protocol</p>
            </div>
          </div>

          {/* Integration Logos Flow */}
          <div className="flex items-center justify-center gap-6 mb-4 py-3 bg-white/[0.02] rounded-xl border border-white/[0.04] flex-shrink-0">
            {/* Google */}
            <div className="flex flex-col items-center gap-2">
              <div className="w-12 h-12 rounded-full bg-white flex items-center justify-center shadow-lg">
                <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                </svg>
              </div>
              <span className="text-[10px] text-ink-tertiary font-medium">Google AP2</span>
            </div>

            <div className="flex space-x-1">
              <div className="w-1.5 h-1.5 rounded-full bg-white/[0.08]" />
              <div className="w-1.5 h-1.5 rounded-full bg-white/[0.15]" />
              <div className="w-1.5 h-1.5 rounded-full bg-white/[0.25]" />
            </div>

            {/* Merchant */}
            <div className="flex flex-col items-center gap-2">
              <div className="w-14 h-14 rounded-full bg-void flex items-center justify-center shadow-lg border-2 border-white/10 relative overflow-hidden">
                <span className="text-white font-black text-2xl uppercase">{merchant ? merchant.charAt(0) : 'I'}</span>
              </div>
              <span className="text-[10px] text-ink-tertiary font-medium max-w-[80px] text-center truncate">{merchant}</span>
            </div>

            <div className="flex space-x-1">
              <div className="w-1.5 h-1.5 rounded-full bg-pink-500/20" />
              <div className="w-1.5 h-1.5 rounded-full bg-pink-500/40" />
              <div className="w-1.5 h-1.5 rounded-full bg-pink-500/60" />
            </div>

            {/* Swiggy Instamart */}
            <div className="flex flex-col items-center gap-2">
              <div className="w-12 h-12 rounded-full bg-gradient-to-r from-pink-500 to-orange-500 flex items-center justify-center shadow-lg shadow-pink-500/20">
                <span className="text-white font-black text-xl tracking-tighter" style={{ fontFamily: 'sans-serif' }}>IM</span>
              </div>
              <span className="text-[10px] text-ink-tertiary font-medium">Instamart</span>
            </div>
          </div>

          {/* Scrollable Content Container */}
          <div className="flex-1 overflow-y-auto pr-1 mb-4">
            {!isApproving ? (
              <>
                {/* Transaction Details */}
                <div className="space-y-3 mb-6">
                  <DetailRow icon={Store} label="Merchant" value={merchant} />
                  <DetailRow icon={User} label="Agent" value="MealOS" />
                  <DetailRow icon={CreditCard} label="Payment" value={paymentMethod || 'Auto'} />
                  {coupon && (
                    <DetailRow
                      icon={() => (
                        <div className="w-4 h-4 rounded bg-pink-500/20 flex items-center justify-center">
                          <span className="text-[10px] text-pink-500 font-bold">%</span>
                        </div>
                      )}
                      label="Coupon Applied"
                      value={coupon}
                      valueClass="text-pink-500 font-medium"
                    />
                  )}
                </div>

                {/* Cart Items */}
                {items && items.length > 0 && (
                  <div className="bg-void/60 rounded-xl p-3 border border-white/[0.06] mb-4">
                    <div className="flex items-center gap-2 mb-2 pb-2 border-b border-white/[0.04]">
                      <Package className="w-4 h-4 text-pink-500" />
                      <span className="text-xs font-semibold text-ink-primary">Cart Items</span>
                    </div>
                    <div className="space-y-1 max-h-[140px] overflow-y-auto">
                      {items.map((it, j) => (
                        <div key={j} className="flex justify-between text-xs py-0.5">
                          <span className="text-ink-secondary">{it.quantity}× {it.name}</span>
                          <span className="text-ink-primary font-mono">₹{(it.price * it.quantity).toFixed(0)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Bill Breakdown */}
                <div className="bg-void/60 rounded-xl p-4 border border-white/[0.06] mb-4">
                  <div className="flex justify-between text-xs mb-2">
                    <span className="text-ink-tertiary">Subtotal</span>
                    <span className="text-ink-secondary font-mono">₹{subtotal.toFixed(0)}</span>
                  </div>
                  {discount > 0 && (
                    <div className="flex justify-between text-xs mb-2">
                      <span className="text-pink-500">🏷 Discount</span>
                      <span className="text-pink-500 font-mono font-medium">−₹{discount.toFixed(0)}</span>
                    </div>
                  )}
                  {handlingFee > 0 && (
                    <div className="flex justify-between text-xs mb-2">
                      <span className="text-ink-tertiary">Handling Fee</span>
                      <span className="text-ink-secondary font-mono">₹{handlingFee.toFixed(0)}</span>
                    </div>
                  )}
                  {smallCartFee > 0 && (
                    <div className="flex justify-between text-xs mb-2">
                      <span className="text-ink-tertiary">Small Cart Fee</span>
                      <span className="text-ink-secondary font-mono">₹{smallCartFee.toFixed(0)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-xs mb-2">
                    <span className="text-ink-tertiary">Delivery Fee</span>
                    <span className={`font-mono ${deliveryFee > 0 ? 'text-ink-secondary' : 'text-emerald'}`}>
                      {deliveryFee > 0 ? `₹${deliveryFee.toFixed(0)}` : 'FREE'}
                    </span>
                  </div>
                  {taxes > 0 && (
                    <div className="flex justify-between text-xs mb-3">
                      <span className="text-ink-tertiary">GST & Charges</span>
                      <span className="text-ink-secondary font-mono">₹{taxes.toFixed(0)}</span>
                    </div>
                  )}
                  
                  <div className="border-t border-white/[0.06] pt-3 flex flex-col items-center">
                    <span className="text-xs text-ink-tertiary block mb-1">To Pay</span>
                    <span className="text-4xl font-black bg-gradient-to-r from-pink-500 to-orange-500 text-transparent bg-clip-text">
                      ₹{finalAmount.toFixed(0)}
                    </span>
                    <span className="text-xs text-ink-secondary block mt-2">
                      Est. delivery: {deliveryTime} min
                    </span>
                  </div>
                </div>
              </>
            ) : (
              /* Verification Steps */
              <div className="space-y-4">
                <p className="text-sm text-ink-secondary text-center mb-6">
                  Processing authorization...
                </p>
                {verificationSteps.map((step, i) => (
                  <motion.div
                    key={i}
                    className="flex items-center gap-3 py-2"
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.3 }}
                  >
                    {step.status === 'success' && (
                      <CheckCircle2 className="w-5 h-5 text-emerald flex-shrink-0" />
                    )}
                    {step.status === 'processing' && (
                      <Loader2 className="w-5 h-5 text-pink-500 animate-spin flex-shrink-0" />
                    )}
                    {step.status === 'waiting' && (
                      <div className="w-5 h-5 rounded-full border border-white/[0.1] flex-shrink-0" />
                    )}
                    <span className={`text-sm font-medium ${
                      step.status === 'success' ? 'text-emerald' :
                      step.status === 'processing' ? 'text-pink-500' :
                      'text-ink-tertiary'
                    }`}>
                      {step.label}
                    </span>
                    {step.status === 'success' && (
                      <span className="text-[10px] font-mono text-emerald/60 ml-auto">
                        [SUCCESS]
                      </span>
                    )}
                    {step.status === 'processing' && (
                      <span className="text-[10px] font-mono text-pink-500/60 ml-auto animate-pulse">
                        [PROCESSING]
                      </span>
                    )}
                  </motion.div>
                ))}
              </div>
            )}
          </div>

          {/* Fixed Footer (Actions & Warning) */}
          {!isApproving && (
            <>
              {/* Warning */}
              <p className="text-[11px] text-ink-tertiary text-center mb-4 leading-relaxed flex-shrink-0">
                This will place a <strong className="text-ink-secondary">real order</strong> on Instamart via MCP.
                Payment via <strong className="text-ink-secondary">{paymentMethod || 'auto-selected method'}</strong>.
              </p>

              {/* Actions */}
              <div className="flex gap-3 flex-shrink-0">
                <button onClick={onDecline} className="btn-decline flex-1">
                  Decline
                </button>
                <button onClick={onApprove} className="btn-approve flex-1 bg-gradient-to-r from-pink-500 to-orange-500 hover:from-pink-600 hover:to-orange-600 border-0">
                  Approve & Order
                </button>
              </div>
            </>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

const DetailRow: React.FC<{ icon: any; label: string; value: string; valueClass?: string }> = ({ icon: Icon, label, value, valueClass }) => (
  <div className="flex items-center justify-between py-2 border-b border-white/[0.04]">
    <div className="flex items-center gap-2 text-ink-secondary">
      <Icon className="w-4 h-4" />
      <span className="text-xs">{label}</span>
    </div>
    <span className={`text-sm font-medium ${valueClass || 'text-ink-primary'}`}>{value}</span>
  </div>
);

export default InstamartAP2Modal;
