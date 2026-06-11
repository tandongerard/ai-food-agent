import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { ShoppingBag, Tag, Receipt, Package, CheckCircle2 } from 'lucide-react';

interface InstamartSummaryProps {
  cart: {
    items: Array<{ name: string; quantity: number; price: number }>;
    subtotal: number;
    deliveryFee: number;
    taxes: number;
    handlingFee?: number;
    smallCartFee?: number;
    toPay: number;
    delay?: number;
  };
  onNewOrder: () => void;
}

const InstamartSummary: React.FC<InstamartSummaryProps> = ({ cart, onNewOrder }) => {
  return (
    <div className="max-w-2xl mx-auto w-full pt-12 pb-24 px-6 animate-fade-in">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
      >
        <div className="text-center mb-10">
          <h2 className="text-4xl font-black mb-3">
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-pink-500 to-orange-500">
              Instamart Cart
            </span>
          </h2>
          <p className="text-ink-secondary flex items-center justify-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-orange-500" />
            Items sourced and ready for checkout
          </p>
        </div>

        <div className="bg-white/[0.03] border border-orange-500/20 rounded-3xl overflow-hidden shadow-2xl backdrop-blur-xl">
          <div className="bg-gradient-to-r from-pink-500/20 to-orange-500/20 px-6 py-4 border-b border-orange-500/20 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Package className="w-6 h-6 text-orange-400" />
              <h3 className="text-lg font-bold text-white tracking-wide">Grocery Order</h3>
            </div>
            {cart.delay && cart.delay > 0 ? (
              <span className="px-3 py-1 rounded-full bg-orange-500/20 text-orange-300 text-xs font-bold border border-orange-500/30">
                Scheduled in {cart.delay} min
              </span>
            ) : null}
          </div>

          <div className="p-6 space-y-6">
            <div className="space-y-4">
              {cart.items.map((item, idx) => (
                <div key={idx} className="flex justify-between items-start border-b border-white/[0.05] pb-4 last:border-0 last:pb-0">
                  <div>
                    <div className="font-semibold text-white/90">{item.name}</div>
                    <div className="text-sm text-ink-tertiary">Qty: {item.quantity}</div>
                  </div>
                  <div className="font-medium">₹{item.price * item.quantity}</div>
                </div>
              ))}
            </div>

            <div className="bg-black/20 rounded-2xl p-5 space-y-3">
              <div className="flex justify-between text-sm text-ink-secondary">
                <span className="flex items-center gap-2"><ShoppingBag className="w-4 h-4" /> Item Total</span>
                <span>₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between text-sm text-ink-secondary">
                <span className="flex items-center gap-2"><Package className="w-4 h-4" /> Delivery Fee</span>
                <span>{cart.deliveryFee > 0 ? `₹${cart.deliveryFee}` : <span className="text-orange-400 font-medium">FREE</span>}</span>
              </div>
              {cart.handlingFee && cart.handlingFee > 0 ? (
                <div className="flex justify-between text-sm text-ink-secondary">
                  <span className="flex items-center gap-2"><Receipt className="w-4 h-4" /> Handling Fee</span>
                  <span>₹{cart.handlingFee}</span>
                </div>
              ) : null}
              {cart.smallCartFee && cart.smallCartFee > 0 ? (
                <div className="flex justify-between text-sm text-ink-secondary">
                  <span className="flex items-center gap-2"><Receipt className="w-4 h-4" /> Small Cart Fee</span>
                  <span>₹{cart.smallCartFee}</span>
                </div>
              ) : null}
              <div className="flex justify-between text-sm text-ink-secondary border-b border-white/[0.05] pb-3">
                <span className="flex items-center gap-2"><Receipt className="w-4 h-4" /> Taxes & Charges</span>
                <span>₹{cart.taxes}</span>
              </div>
              <div className="flex justify-between text-lg font-bold text-white pt-2">
                <span>To Pay</span>
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-pink-500 to-orange-500">₹{cart.toPay}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-8 text-center">
          <p className="text-sm text-ink-tertiary mb-6">
            Items have been added to your Instamart cart. Complete checkout here to place your order.
          </p>
          <button
            onClick={onNewOrder}
            className="px-8 py-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-white font-medium transition-colors"
          >
            New Order
          </button>
        </div>
      </motion.div>
    </div>
  );
};

export default InstamartSummary;
