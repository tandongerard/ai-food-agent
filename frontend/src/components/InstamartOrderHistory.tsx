import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ShoppingBag, Clock, CreditCard, Receipt } from 'lucide-react';

interface InstamartOrder {
  id: number;
  order_id: string;
  restaurant: string;
  item: string;
  amount: number;
  delivery_fee?: number;
  taxes?: number;
  total?: number;
  payment_method?: string;
  status: string;
  timestamp: string;
}

interface InstamartOrderHistoryProps {
  isOpen: boolean;
  onClose: () => void;
  orders: InstamartOrder[];
}

const InstamartOrderHistory: React.FC<InstamartOrderHistoryProps> = ({ isOpen, onClose, orders }) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />

          {/* Drawer */}
          <motion.div
            className="fixed top-0 right-0 bottom-0 w-full max-w-md bg-panel border-l border-white/[0.06] z-50 flex flex-col"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 300 }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.06]">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-pink-500" />
                <h2 className="text-lg font-bold text-ink-primary bg-gradient-to-r from-pink-500 to-orange-500 text-transparent bg-clip-text">
                  Instamart History
                </h2>
              </div>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-lg border border-white/[0.06] flex items-center justify-center text-ink-secondary hover:text-ink-primary hover:bg-white/[0.04] transition-all"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Orders list */}
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
              {orders.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-center py-12">
                  <ShoppingBag className="w-12 h-12 text-pink-500/30 mb-3" />
                  <p className="text-sm text-ink-secondary">No grocery orders yet</p>
                  <p className="text-xs text-ink-tertiary mt-1">
                    Your Instamart purchases will appear here
                  </p>
                </div>
              ) : (
                orders.map((order) => {
                  const itemsList = order.item ? order.item.split(', ') : [];
                  const finalAmount = order.total || order.amount;

                  return (
                    <motion.div
                      key={order.id}
                      className="bg-white/[0.02] border border-orange-500/10 rounded-2xl p-4 hover:border-orange-500/20 transition-all"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                    >
                      <div className="flex items-start justify-between mb-3">
                        <div>
                          <span className="px-2 py-0.5 rounded-md bg-pink-500/10 text-pink-400 text-[10px] font-bold border border-pink-500/20">
                            Instamart
                          </span>
                          <span className="ml-2 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 text-[10px] font-bold border border-emerald-500/20">
                            {order.status || 'Placed'}
                          </span>
                          {order.order_id && (
                            <p className="text-[10px] font-mono text-ink-tertiary mt-1.5">
                              ID: #{order.order_id}
                            </p>
                          )}
                        </div>
                        <span className="text-base font-extrabold bg-gradient-to-r from-pink-500 to-orange-500 text-transparent bg-clip-text">
                          ₹{finalAmount.toFixed(0)}
                        </span>
                      </div>

                      {/* Items */}
                      <div className="space-y-1 mb-3 bg-black/10 rounded-xl p-2.5 border border-white/[0.02]">
                        {itemsList.map((item, idx) => (
                          <div key={idx} className="text-xs text-ink-secondary flex justify-between">
                            <span>{item}</span>
                          </div>
                        ))}
                      </div>

                      {/* Bottom stats */}
                      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[10px] text-ink-tertiary font-mono pt-2 border-t border-white/[0.04]">
                        <span className="flex items-center gap-1">
                          <CreditCard className="w-3 h-3 text-orange-400" />
                          {order.payment_method || 'Wallet'}
                        </span>
                        {(order.delivery_fee !== undefined && order.delivery_fee > 0) && (
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3 text-pink-400" />
                            Delivery: ₹{order.delivery_fee}
                          </span>
                        )}
                        {(order.taxes !== undefined && order.taxes > 0) && (
                          <span className="flex items-center gap-1">
                            <Receipt className="w-3 h-3 text-pink-400" />
                            Taxes: ₹{order.taxes}
                          </span>
                        )}
                        <span className="ml-auto text-ink-tertiary">
                          {order.timestamp ? new Date(order.timestamp).toLocaleDateString() : ''}
                        </span>
                      </div>
                    </motion.div>
                  );
                })
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};

export default InstamartOrderHistory;
