import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Package, Clock, CreditCard } from 'lucide-react';

interface Order {
  id: number;
  restaurant: string;
  item: string;
  amount: number;
  deliveryTime: number;
  status: string;
  timestamp: string;
}

interface OrderHistoryProps {
  isOpen: boolean;
  onClose: () => void;
  orders: Order[];
}

const OrderHistory: React.FC<OrderHistoryProps> = ({ isOpen, onClose, orders }) => {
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
              <h2 className="text-lg font-bold text-ink-primary">Order History</h2>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-lg border border-white/[0.06] flex items-center justify-center text-ink-secondary hover:text-ink-primary hover:bg-white/[0.04] transition-all"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Orders list */}
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
              {orders.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-center py-12">
                  <Package className="w-12 h-12 text-ink-tertiary mb-3" />
                  <p className="text-sm text-ink-secondary">No orders yet</p>
                  <p className="text-xs text-ink-tertiary mt-1">
                    Place your first order to see it here
                  </p>
                </div>
              ) : (
                orders.map((order) => (
                  <motion.div
                    key={order.id}
                    className="glass-panel p-4"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                  >
                    <div className="flex items-start justify-between mb-2">
                      <div>
                        <h4 className="text-sm font-semibold text-ink-primary">{order.restaurant}</h4>
                        <p className="text-xs text-ink-secondary">{order.item}</p>
                      </div>
                      <span className="text-sm font-bold text-swiggy">₹{order.amount}</span>
                    </div>
                    <div className="flex items-center gap-4 text-[10px] text-ink-tertiary font-mono">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {order.deliveryTime} min
                      </span>
                      <span className="flex items-center gap-1">
                        <CreditCard className="w-3 h-3" />
                        COD
                      </span>
                      <span className="ml-auto">{order.timestamp}</span>
                    </div>
                  </motion.div>
                ))
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};

export default OrderHistory;
