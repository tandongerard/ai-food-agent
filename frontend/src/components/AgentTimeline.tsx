import React from 'react';
import {
  MapPin, Search, UtensilsCrossed, ShoppingCart, Ticket,
  CreditCard, Navigation, CheckCircle2, Loader2, AlertCircle, Clock, Star, XCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

/* ─── Types ─── */

interface ToolCall {
  tool: string;
  status: 'pending' | 'calling' | 'success' | 'error';
  durationMs?: number;
}

interface LogEntry {
  timestamp: string;
  level: string;
  source: string;
  message: string;
}

interface Restaurant {
  name: string;
  rating: number;
  deliveryTime: number;
  cuisines?: string[];
  cloudinaryImageId?: string;
  menuItems?: { name: string; price: number; isVeg?: boolean }[];
}

interface AgentTimelineProps {
  userQuery: string;
  currentState: string;
  toolCalls: ToolCall[];
  logs: LogEntry[];
  restaurant: Restaurant | null;
  addressLabel?: string | null;
  cartTotal: number | null;
  scheduleInfo?: { waitTimeMin: number; targetTime: number; eta: number } | null;
  onCancelScheduled?: () => void;
  onRequestAP2?: () => void;
}

/* ─── Pipeline Config ─── */

const STEPS = [
  { id: 'get_addresses',       label: 'Resolving your address',     icon: MapPin,            state: 'resolving_address' },
  { id: 'search_restaurants',  label: 'Searching restaurants',       icon: Search,            state: 'searching_restaurants' },
  { id: 'get_restaurant_menu', label: 'Loading menu',                icon: UtensilsCrossed,   state: 'fetching_menu' },
  { id: 'update_food_cart',    label: 'Building your cart',          icon: ShoppingCart,       state: 'building_cart' },
  { id: 'apply_food_coupon',   label: 'Checking coupons',           icon: Ticket,            state: 'applying_coupons' },
  { id: 'scheduling_order',    label: 'Scheduling delivery',        icon: Clock,             state: 'scheduling_order' },
  { id: 'place_food_order',    label: 'Placing order',              icon: CreditCard,        state: 'placing_order' },
  { id: 'track_food_order',    label: 'Tracking delivery',          icon: Navigation,        state: 'tracking' },
];

const STATE_ORDER = [
  'idle', 'analyzing', 'resolving_address', 'searching_restaurants',
  'fetching_menu', 'building_cart', 'applying_coupons', 'requesting_ap2',
  'scheduling_order', 'placing_order', 'tracking', 'completed'
];

/* ─── Component ─── */

const AgentTimeline: React.FC<AgentTimelineProps> = ({
  userQuery,
  currentState,
  toolCalls,
  logs,
  restaurant,
  addressLabel,
  cartTotal,
  scheduleInfo,
  onCancelScheduled,
}) => {
  const currentIdx = STATE_ORDER.indexOf(currentState);

  const getStepStatus = (step: typeof STEPS[0]) => {
    const tc = toolCalls.find(t => t.tool === step.id);
    if (tc) {
      if (tc.status === 'calling') return 'active';
      if (tc.status === 'success') return 'completed';
      if (tc.status === 'error') return 'error';
    }
    const stepIdx = STATE_ORDER.indexOf(step.state);
    if (stepIdx < 0) return 'pending';
    if (currentIdx > stepIdx) return 'completed';
    if (currentState === step.state) return 'active';
    return 'pending';
  };

  const getStepDuration = (step: typeof STEPS[0]) => {
    const tc = toolCalls.find(t => t.tool === step.id);
    return tc?.durationMs;
  };

  // Determine which contextual cards to show inline
  const showRestaurantCard = restaurant && currentIdx >= STATE_ORDER.indexOf('fetching_menu');
  const showCartSummary = cartTotal != null && currentIdx >= STATE_ORDER.indexOf('applying_coupons');

  return (
    <div className="w-full h-full animate-slide-up flex flex-col">
      {/* Title */}
      <h3 className="font-headline-md text-primary mb-8">Order Pipeline</h3>

      {/* Vertical Timeline */}
      <div className="relative flex-1">
        {/* Timeline line */}
        <div className="pipeline-line" />
        {/* Progress line */}
        <div className="pipeline-progress" style={{ height: `${Math.min(100, Math.max(0, (currentIdx / (STEPS.length - 1)) * 100))}%` }} />

        {STEPS.map((step, i) => {
          const status = getStepStatus(step);
          const duration = getStepDuration(step);
          const Icon = step.icon;
          const isVisible = status !== 'pending' || i === 0;

          if (!isVisible && currentIdx < STATE_ORDER.indexOf(step.state)) return null;

          return (
            <AnimatePresence key={step.id}>
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1, duration: 0.4 }}
                className="relative flex items-start gap-4 mb-6"
              >
                {/* Node dot */}
                <div className={`relative z-10 w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 transition-all duration-500 mt-1 ${
                  status === 'active'
                    ? 'bg-primary-container border-2 border-primary-container glow-orange animate-pulse'
                    : status === 'completed'
                    ? 'bg-primary-container glow-orange'
                    : status === 'error'
                    ? 'bg-error border border-error'
                    : 'bg-white/10 opacity-30 grayscale'
                }`}>
                  {status === 'active' && <div className="w-2 h-2 rounded-full bg-white animate-pulse" />}
                  {status === 'completed' && <CheckCircle2 className="w-[12px] h-[12px] text-white" style={{ fontVariationSettings: "'FILL' 1" }} />}
                  {status === 'error' && <AlertCircle className="w-[12px] h-[12px] text-white" />}
                  {status === 'pending' && <div className="w-2 h-2 rounded-full bg-transparent" />}
                </div>

                {/* Content */}
                <div className={`flex-1 min-w-0 ${status === 'pending' && i !== 0 ? 'opacity-50 grayscale' : ''}`}>
                  <div className="flex flex-col">
                    <p className="font-label-md text-primary uppercase tracking-widest text-[10px]">Step {i + 1}</p>
                    <p className="font-body-md text-on-surface font-semibold flex items-center gap-2">
                      <span className={`text-sm font-medium ${
                        status === 'active' ? 'text-swiggy' :
                        status === 'completed' ? 'text-ink-primary' :
                        status === 'error' ? 'text-red-400' :
                        'text-ink-tertiary'
                      }`}>
                        {step.label}
                      </span>
                      {duration && status === 'completed' && (
                        <span className="text-[10px] font-mono text-emerald/50">{duration}ms</span>
                      )}
                    </p>
                  </div>

                  {/* Contextual detail for completed steps */}
                  {status === 'completed' && step.id === 'get_addresses' && (
                    <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-xs text-ink-secondary mt-1">
                      📍 {addressLabel || 'Home address resolved'}
                    </motion.p>
                  )}

                  {status === 'completed' && step.id === 'search_restaurants' && restaurant && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-3 mt-2">
                      {restaurant.cloudinaryImageId && (
                        <img 
                          src={`https://media-assets.swiggy.com/swiggy/image/upload/fl_lossy,f_auto,q_auto,w_40,h_40,c_fill/${restaurant.cloudinaryImageId}`}
                          alt={restaurant.name}
                          className="w-8 h-8 rounded-lg object-cover bg-white/[0.04]"
                        />
                      )}
                      <p className="text-xs text-ink-secondary">
                        Found <span className="text-swiggy-light font-medium">{restaurant.name}</span>
                      </p>
                    </motion.div>
                  )}

                  {/* Inline restaurant card after menu loads */}
                  {step.id === 'get_restaurant_menu' && showRestaurantCard && status === 'completed' && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="mt-3 rounded-xl bg-panel/80 border border-white/[0.06] p-4"
                    >
                      <div className="flex items-start justify-between mb-2">
                        <div className="flex items-center gap-3">
                          {restaurant.cloudinaryImageId && (
                            <img 
                              src={`https://media-assets.swiggy.com/swiggy/image/upload/fl_lossy,f_auto,q_auto,w_80,h_80,c_fill/${restaurant.cloudinaryImageId}`}
                              alt={restaurant.name}
                              className="w-12 h-12 rounded-xl object-cover border border-white/[0.06]"
                            />
                          )}
                          <div>
                            <h4 className="text-base font-bold text-ink-primary">{restaurant.name}</h4>
                            {restaurant.cuisines?.length ? (
                              <p className="text-[11px] text-ink-tertiary mt-0.5">{restaurant.cuisines.join(' • ')}</p>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-1 bg-emerald/10 px-2 py-0.5 rounded-md">
                            <Star className="w-3 h-3 text-emerald fill-emerald" />
                            <span className="text-xs font-bold text-emerald">{restaurant.rating?.toFixed(1)}</span>
                          </div>
                          <div className="flex items-center gap-1 text-ink-secondary">
                            <Clock className="w-3 h-3" />
                            <span className="text-xs">{restaurant.deliveryTime} min</span>
                          </div>
                        </div>
                      </div>
                      {restaurant.menuItems?.length ? (
                        <div className="border-t border-white/[0.04] pt-2 mt-2 space-y-1.5">
                          {restaurant.menuItems.map((item, idx) => (
                            <div key={idx} className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <div className={`w-3 h-3 rounded-sm border flex items-center justify-center ${item.isVeg ? 'border-emerald' : 'border-red-500'}`}>
                                  <div className={`w-1.5 h-1.5 rounded-full ${item.isVeg ? 'bg-emerald' : 'bg-red-500'}`} />
                                </div>
                                <span className="text-sm text-ink-primary">{item.name}</span>
                              </div>
                              <span className="text-sm font-medium text-ink-secondary">₹{item.price}</span>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </motion.div>
                  )}

                  {/* Cart total after coupons */}
                  {step.id === 'apply_food_coupon' && showCartSummary && status === 'completed' && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="mt-2 flex items-center gap-2"
                    >
                      <span className="text-xs text-ink-secondary">Cart total:</span>
                      <span className="text-sm font-bold gradient-text-swiggy">₹{cartTotal}</span>
                    </motion.div>
                  )}

                  {/* Scheduling wait message */}
                  {step.id === 'scheduling_order' && scheduleInfo && status === 'active' && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="mt-3 p-3 rounded-xl bg-swiggy/10 border border-swiggy/20 text-sm"
                    >
                      <p className="text-swiggy-light font-medium flex items-center gap-2">
                        <Clock className="w-4 h-4 animate-pulse" />
                        Waiting {scheduleInfo.waitTimeMin} mins...
                      </p>
                      <p className="text-xs text-swiggy/70 mt-1 leading-relaxed">
                        To hit your {scheduleInfo.targetTime} min delivery target, we'll auto-place the order when the restaurant's ETA ({scheduleInfo.eta} min) aligns.
                      </p>
                      {onCancelScheduled && (
                        <button
                          onClick={onCancelScheduled}
                          className="mt-3 flex items-center gap-2 px-4 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-semibold hover:bg-red-500/20 hover:border-red-500/50 transition-all duration-200"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Cancel Scheduled Order
                        </button>
                      )}
                    </motion.div>
                  )}
                </div>
              </motion.div>
            </AnimatePresence>
          );
        })}

        {/* Completed message */}
        {currentState === 'completed' && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="relative flex items-start gap-4 mt-2"
          >
            <div className="relative z-10 w-10 h-10 rounded-xl bg-emerald/15 border border-emerald/40 flex items-center justify-center flex-shrink-0 shadow-glow-emerald">
              <CheckCircle2 className="w-5 h-5 text-emerald" />
            </div>
            <div className="pt-2">
              <span className="text-base font-bold text-emerald">Order placed successfully!</span>
              <p className="text-xs text-ink-secondary mt-1">Your food is being prepared. Sit tight!</p>
            </div>
          </motion.div>
        )}

        {/* AP2 waiting indicator */}
        {currentState === 'requesting_ap2' && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="relative flex items-start gap-4 mt-2"
          >
            <div className="relative z-10 w-10 h-10 rounded-xl bg-accent-purple/15 border border-accent-purple/40 flex items-center justify-center flex-shrink-0 shadow-glow-purple animate-pulse">
              <CreditCard className="w-5 h-5 text-accent-purple" />
            </div>
            <div className="pt-2">
              <span className="text-sm font-medium text-accent-purple-light">Waiting for AP2 authorization...</span>
            </div>
          </motion.div>
        )}
      </div>

      {/* Execution Trace (collapsed by default, subtle) */}
      {logs.length > 0 && (
        <details className="mt-8 group">
          <summary className="text-[10px] font-mono text-ink-tertiary cursor-pointer hover:text-ink-secondary transition-colors tracking-wider uppercase">
            Execution trace ({logs.length} events)
          </summary>
          <div className="mt-2 bg-void/60 rounded-lg border border-white/[0.04] p-3 max-h-[200px] overflow-y-auto">
            {logs.map((log, i) => (
              <div key={i} className="log-entry" style={{ animationDelay: `${i * 10}ms` }}>
                <span className="timestamp">{log.timestamp}</span>
                {' '}
                <span className={
                  log.source === 'mcp' ? 'source-mcp' :
                  log.source === 'ap2' ? 'source-ap2' :
                  log.source === 'error' ? 'source-error' :
                  log.source === 'success' ? 'source-success' :
                  'source-system'
                }>
                  {log.source === 'mcp' ? '[MCP]' :
                   log.source === 'ap2' ? '[AP2]' :
                   log.source === 'success' ? '[✓]' :
                   log.source === 'error' ? '[✗]' :
                   '[SYS]'}
                </span>
                {' '}
                <span className="text-ink-secondary">{log.message}</span>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
};

export default AgentTimeline;
