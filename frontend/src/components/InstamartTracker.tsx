import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Package, Clock, CheckCircle2, Loader2, AlertCircle } from 'lucide-react';

interface InstamartTrackerProps {
  order: {
    orderId: string | null;
    status: 'queued' | 'placing' | 'placed' | 'delivered' | 'failed';
    items: Array<{ name: string; quantity: number }>;
    toPay: number;
    delay?: number;
  };
  onNewOrder: () => void;
}

const InstamartTracker: React.FC<InstamartTrackerProps> = ({ order, onNewOrder }) => {
  const isComplete = order.status === 'placed' || order.status === 'delivered';
  const isFailed = order.status === 'failed';

  return (
    <div className="max-w-2xl mx-auto w-full pt-12 pb-24 px-6 animate-fade-in">
      <div className="text-center mb-12">
        <h2 className="text-4xl font-black mb-3">
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-pink-500 to-orange-500">
            Instamart Order
          </span>
        </h2>
        <p className="text-ink-secondary flex items-center justify-center gap-2">
          <Package className="w-5 h-5 text-orange-500" />
          {isComplete ? 'Order placed successfully!' : isFailed ? 'Order failed' : 'Processing your grocery order...'}
        </p>
      </div>

      <motion.div
        layout
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className={`bg-white/[0.03] border rounded-3xl overflow-hidden shadow-2xl backdrop-blur-xl transition-colors duration-500 ${
          isComplete ? 'border-green-500/30' : isFailed ? 'border-red-500/30' : 'border-orange-500/30'
        }`}
      >
        <div className={`px-6 py-4 border-b flex items-center justify-between ${
          isComplete ? 'bg-green-500/10 border-green-500/20' : isFailed ? 'bg-red-500/10 border-red-500/20' : 'bg-gradient-to-r from-pink-500/10 to-orange-500/10 border-orange-500/20'
        }`}>
          <div className="flex items-center gap-3">
            {order.status === 'queued' ? <Clock className="w-6 h-6 text-orange-400" /> :
             order.status === 'placing' ? <Loader2 className="w-6 h-6 text-orange-400 animate-spin" /> :
             order.status === 'placed' ? <CheckCircle2 className="w-6 h-6 text-green-400" /> :
             order.status === 'failed' ? <AlertCircle className="w-6 h-6 text-red-400" /> :
             <Package className="w-6 h-6 text-orange-400" />}
            <h3 className="text-lg font-bold text-white tracking-wide">
              {order.status === 'queued' ? 'Scheduled' :
               order.status === 'placing' ? 'Placing Order...' :
               order.status === 'placed' ? 'Order Confirmed' :
               order.status === 'failed' ? 'Failed' : 'Status Unknown'}
            </h3>
          </div>
          {order.orderId && (
            <span className="font-mono text-sm text-ink-tertiary">#{order.orderId}</span>
          )}
        </div>

        <div className="p-6">
          <div className="space-y-4 mb-6">
            {order.items.map((item, idx) => (
              <div key={idx} className="flex justify-between items-center text-sm">
                <span className="text-white/80">{item.name}</span>
                <span className="text-ink-tertiary">x{item.quantity}</span>
              </div>
            ))}
          </div>
          <div className="flex justify-between items-center pt-4 border-t border-white/[0.05]">
            <span className="text-ink-secondary">Total Paid</span>
            <span className="text-lg font-bold text-white">₹{order.toPay}</span>
          </div>
        </div>

        {order.status === 'queued' && order.delay && (
          <div className="bg-black/20 p-4 text-center border-t border-white/[0.05]">
            <p className="text-sm text-orange-300 flex items-center justify-center gap-2">
              <span className="relative flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-orange-500"></span>
              </span>
              Placing automatically in {order.delay} minutes
            </p>
          </div>
        )}
      </motion.div>

      <AnimatePresence>
        {(isComplete || isFailed) && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-12 text-center"
          >
            <button
              onClick={onNewOrder}
              className="px-8 py-3 rounded-xl bg-gradient-to-r from-pink-500 to-orange-500 text-white font-bold shadow-lg shadow-orange-500/25 hover:shadow-orange-500/40 hover:scale-105 transition-all"
            >
              Order Again
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default InstamartTracker;
