import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  Clock,
  ChefHat,
  Bike,
  MapPin,
  Package,
  RefreshCw,
  Phone,
  Store,
  Home,
} from 'lucide-react';

/* ─── Types ─── */

interface OrderTrackingProps {
  orderId: string;
  restaurant: string;
  item: string;
  amount: number;
  eta: number;
  onNewOrder: () => void;
}

interface TrackingStep {
  id: string;
  label: string;
  icon: React.FC<React.SVGProps<SVGSVGElement> & { size?: number | string }>;
}

type StepStatus = 'completed' | 'active' | 'pending';

/* ─── Timeline Config ─── */

const TIMELINE_STEPS: TrackingStep[] = [
  { id: 'confirmed',  label: 'Order Confirmed',       icon: CheckCircle2 },
  { id: 'preparing',  label: 'Restaurant Preparing',  icon: ChefHat },
  { id: 'picked_up',  label: 'Rider Picked Up',       icon: Package },
  { id: 'on_the_way', label: 'On the Way',            icon: Bike },
  { id: 'delivered',  label: 'Delivered',              icon: MapPin },
];

const STEP_ORDER = TIMELINE_STEPS.map((s) => s.id);

/** Map API status string → step id */
const mapStatusToStep = (status: string): string => {
  const normalized = status.toLowerCase().replace(/[\s-]+/g, '_');
  const mapping: Record<string, string> = {
    confirmed:       'confirmed',
    order_confirmed: 'confirmed',
    preparing:       'preparing',
    restaurant_preparing: 'preparing',
    picked_up:       'picked_up',
    rider_picked_up: 'picked_up',
    on_the_way:      'on_the_way',
    out_for_delivery: 'on_the_way',
    delivered:       'delivered',
  };
  return mapping[normalized] ?? 'confirmed';
};

/* ─── Delivery Route Visualization ─── */

const DeliveryRouteMap: React.FC<{
  currentStepId: string;
  restaurant: string;
  riderName: string | null;
  etaMinutes: number;
}> = ({ currentStepId, restaurant, riderName, etaMinutes }) => {
  const currentIdx = STEP_ORDER.indexOf(currentStepId);
  const isDelivered = currentStepId === 'delivered';

  // Map step to rider position (0 = at restaurant, 100 = delivered)
  const riderProgress = (() => {
    switch (currentStepId) {
      case 'confirmed': return 0;
      case 'preparing': return 5;
      case 'picked_up': return 25;
      case 'on_the_way': return 65;
      case 'delivered': return 100;
      default: return 0;
    }
  })();

  // Status text
  const statusText = (() => {
    switch (currentStepId) {
      case 'confirmed': return 'Order confirmed';
      case 'preparing': return 'Preparing your food';
      case 'picked_up': return 'Rider picked up your order';
      case 'on_the_way': return riderName ? `${riderName} is on the way` : 'Rider is on the way';
      case 'delivered': return 'Order delivered!';
      default: return 'Processing...';
    }
  })();

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      style={{
        position: 'relative',
        borderRadius: 20,
        overflow: 'hidden',
        marginBottom: 24,
        background: 'linear-gradient(180deg, rgba(15, 20, 30, 0.95) 0%, rgba(10, 14, 22, 0.98) 100%)',
        border: '1px solid rgba(255, 255, 255, 0.06)',
        padding: '24px 24px 20px',
      }}
    >
      {/* Ambient glow based on current state */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: isDelivered
            ? 'radial-gradient(ellipse at 50% 30%, rgba(16, 185, 129, 0.08) 0%, transparent 60%)'
            : currentIdx >= 3
            ? 'radial-gradient(ellipse at 70% 40%, rgba(252, 128, 25, 0.08) 0%, transparent 60%)'
            : 'radial-gradient(ellipse at 30% 40%, rgba(252, 128, 25, 0.05) 0%, transparent 60%)',
          pointerEvents: 'none',
        }}
      />

      {/* Live badge */}
      {!isDelivered && (
        <div
          style={{
            position: 'absolute',
            top: 16,
            right: 16,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '4px 10px',
            borderRadius: 20,
            background: 'rgba(252, 128, 25, 0.12)',
            border: '1px solid rgba(252, 128, 25, 0.25)',
          }}
        >
          <div
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: '#FC8019',
              animation: 'status-pulse 2s ease-in-out infinite',
            }}
          />
          <span
            style={{
              fontSize: '0.65rem',
              fontFamily: "'JetBrains Mono', monospace",
              fontWeight: 600,
              color: '#FC8019',
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
            }}
          >
            Live
          </span>
        </div>
      )}

      {/* Status text */}
      <div style={{ position: 'relative', marginBottom: 20 }}>
        <div
          style={{
            fontSize: '0.65rem',
            fontFamily: "'JetBrains Mono', monospace",
            color: 'var(--text-tertiary)',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            marginBottom: 6,
          }}
        >
          {isDelivered ? 'Completed' : 'Order Status'}
        </div>
        <div
          style={{
            fontSize: '1.1rem',
            fontWeight: 700,
            color: isDelivered ? 'var(--accent-emerald)' : 'var(--text-primary)',
          }}
        >
          {statusText}
        </div>
      </div>

      {/* ─── Route Visualization ─── */}
      <div
        style={{
          position: 'relative',
          height: 80,
          margin: '0 12px',
        }}
      >
        {/* Route line (background) */}
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: 32,
            right: 32,
            height: 3,
            borderRadius: 2,
            background: 'rgba(255, 255, 255, 0.06)',
            transform: 'translateY(-50%)',
          }}
        />

        {/* Route line (progress) */}
        <motion.div
          initial={{ width: '0%' }}
          animate={{ width: `${riderProgress}%` }}
          transition={{ duration: 1.2, ease: [0.4, 0, 0.2, 1] }}
          style={{
            position: 'absolute',
            top: '50%',
            left: 32,
            height: 3,
            borderRadius: 2,
            background: isDelivered
              ? 'linear-gradient(90deg, var(--accent-emerald), rgba(16, 185, 129, 0.6))'
              : 'linear-gradient(90deg, #FC8019, rgba(252, 128, 25, 0.6))',
            transform: 'translateY(-50%)',
            maxWidth: 'calc(100% - 64px)',
          }}
        />

        {/* Dashed remaining route */}
        {!isDelivered && riderProgress > 0 && (
          <div
            style={{
              position: 'absolute',
              top: '50%',
              left: `calc(32px + ${Math.min(riderProgress, 95)}% * (100% - 64px) / 100%)`,
              right: 32,
              height: 3,
              borderTop: '2px dashed rgba(255, 255, 255, 0.08)',
              transform: 'translateY(-50%)',
            }}
          />
        )}

        {/* Restaurant marker */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: '50%',
            transform: 'translateY(-50%)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: currentIdx >= 2 ? 'rgba(16, 185, 129, 0.12)' : 'rgba(252, 128, 25, 0.12)',
              border: `1.5px solid ${currentIdx >= 2 ? 'rgba(16, 185, 129, 0.3)' : 'rgba(252, 128, 25, 0.3)'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Store size={16} color={currentIdx >= 2 ? 'var(--accent-emerald)' : '#FC8019'} />
          </div>
          <span
            style={{
              fontSize: '0.6rem',
              fontFamily: "'JetBrains Mono', monospace",
              color: 'var(--text-tertiary)',
              maxWidth: 80,
              textAlign: 'center',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {restaurant}
          </span>
        </div>

        {/* Delivery rider (animated) */}
        {!isDelivered && riderProgress > 0 && (
          <motion.div
            initial={{ left: '32px' }}
            animate={{
              left: `calc(32px + ${Math.min(riderProgress, 92)}% * (100% - 64px) / 100%)`,
            }}
            transition={{ duration: 1.2, ease: [0.4, 0, 0.2, 1] }}
            style={{
              position: 'absolute',
              top: '50%',
              transform: 'translate(-50%, -50%)',
              zIndex: 2,
            }}
          >
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #FC8019, #FF5200)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 0 16px rgba(252, 128, 25, 0.4), 0 0 40px rgba(252, 128, 25, 0.15)',
                animation: 'node-pulse 2s ease-in-out infinite',
              }}
            >
              <Bike size={18} color="#fff" />
            </div>
          </motion.div>
        )}

        {/* Home marker */}
        <div
          style={{
            position: 'absolute',
            right: 0,
            top: '50%',
            transform: 'translateY(-50%)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: isDelivered ? 'rgba(16, 185, 129, 0.12)' : 'rgba(255, 255, 255, 0.04)',
              border: `1.5px solid ${isDelivered ? 'rgba(16, 185, 129, 0.3)' : 'rgba(255, 255, 255, 0.1)'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Home size={16} color={isDelivered ? 'var(--accent-emerald)' : 'var(--text-tertiary)'} />
          </div>
          <span
            style={{
              fontSize: '0.6rem',
              fontFamily: "'JetBrains Mono', monospace",
              color: 'var(--text-tertiary)',
            }}
          >
            You
          </span>
        </div>
      </div>

      {/* ─── Rider Info Bar ─── */}
      {riderName && !isDelivered && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          style={{
            marginTop: 16,
            padding: '12px 16px',
            borderRadius: 12,
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, rgba(252, 128, 25, 0.2), rgba(255, 82, 0, 0.2))',
                border: '1px solid rgba(252, 128, 25, 0.3)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.75rem',
                fontWeight: 700,
                color: '#FC8019',
              }}
            >
              {riderName.charAt(0).toUpperCase()}
            </div>
            <div>
              <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                {riderName}
              </div>
              <div style={{ fontSize: '0.65rem', color: 'var(--text-tertiary)' }}>Delivery Partner</div>
            </div>
          </div>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: '50%',
              background: 'rgba(16, 185, 129, 0.1)',
              border: '1px solid rgba(16, 185, 129, 0.25)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <Phone size={14} color="var(--accent-emerald)" />
          </div>
        </motion.div>
      )}

      {/* ETA pill inside the map */}
      {!isDelivered && (
        <div
          style={{
            marginTop: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <Clock size={14} color="#FC8019" />
          <span
            style={{
              fontSize: '0.85rem',
              fontWeight: 700,
              color: 'var(--text-primary)',
            }}
          >
            {etaMinutes} min
          </span>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>estimated delivery</span>
        </div>
      )}
    </motion.div>
  );
};

/* ─── Component ─── */

const OrderTracking: React.FC<OrderTrackingProps> = ({
  orderId,
  restaurant,
  item,
  amount,
  eta: initialEta,
  onNewOrder,
}) => {
  const [currentStepId, setCurrentStepId] = useState<string>('confirmed');
  const [etaMinutes, setEtaMinutes] = useState<number>(initialEta);
  const [riderName, setRiderName] = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [stepTimes, setStepTimes] = useState<Record<string, string>>({
    confirmed: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  });
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /* ── Fetch tracking updates ── */
  const fetchTracking = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const res = await fetch('/api/track/' + orderId);
      if (!res.ok) throw new Error('Track failed');
      const data = await res.json();

      const mappedStep = mapStatusToStep(data.currentStep ?? data.status ?? '');
      setCurrentStepId(mappedStep);

      if (typeof data.eta === 'number') setEtaMinutes(data.eta);
      if (data.riderName) setRiderName(data.riderName);

      // Record timestamps for newly completed steps
      const newIdx = STEP_ORDER.indexOf(mappedStep);
      setStepTimes((prev) => {
        const next = { ...prev };
        const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        STEP_ORDER.forEach((id, i) => {
          if (i <= newIdx && !next[id]) next[id] = now;
        });
        return next;
      });

      setLastRefresh(new Date());
    } catch {
      // silently ignore – will retry
    } finally {
      setIsRefreshing(false);
    }
  }, [orderId]);

  /* ── Auto-refresh every 30s ── */
  useEffect(() => {
    intervalRef.current = setInterval(fetchTracking, 30_000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [fetchTracking]);

  /* ── Step status helper ── */
  const getStepStatus = (stepId: string): StepStatus => {
    const stepIdx = STEP_ORDER.indexOf(stepId);
    const currentIdx = STEP_ORDER.indexOf(currentStepId);
    if (stepIdx < currentIdx) return 'completed';
    if (stepIdx === currentIdx) return 'active';
    return 'pending';
  };

  const currentIdx = STEP_ORDER.indexOf(currentStepId);
  const isDelivered = currentStepId === 'delivered';

  return (
    <div
      style={{
        width: '100%',
        maxWidth: 720,
        margin: '0 auto',
        padding: '32px 20px',
      }}
    >
      {/* ─── Success Banner ─── */}
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5, ease: [0.4, 0, 0.2, 1] }}
        style={{
          textAlign: 'center',
          marginBottom: 32,
        }}
      >
        {/* Animated checkmark */}
        <div
          style={{
            width: 72,
            height: 72,
            borderRadius: '50%',
            background: 'rgba(16, 185, 129, 0.12)',
            border: '2px solid rgba(16, 185, 129, 0.4)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 20px',
            animation: 'checkmark-burst 0.6s var(--ease-bounce) forwards',
            boxShadow: '0 0 30px rgba(16, 185, 129, 0.2), 0 0 80px rgba(16, 185, 129, 0.08)',
          }}
        >
          <CheckCircle2 size={36} color="var(--accent-emerald)" />
        </div>

        <h2
          style={{
            fontSize: '1.5rem',
            fontWeight: 800,
            background: 'var(--gradient-emerald)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            backgroundClip: 'text',
            marginBottom: 6,
          }}
        >
          {isDelivered ? 'Order Delivered!' : 'Order Placed Successfully!'}
        </h2>

        <p
          style={{
            fontSize: '0.8rem',
            fontFamily: "'JetBrains Mono', monospace",
            color: 'var(--text-tertiary)',
            letterSpacing: '0.05em',
          }}
        >
          ORDER #{orderId}
        </p>

        <p
          style={{
            fontSize: '0.875rem',
            color: 'var(--text-secondary)',
            marginTop: 4,
          }}
        >
          {restaurant}
        </p>
      </motion.div>

      {/* ─── Delivery Route Map ─── */}
      <DeliveryRouteMap
        currentStepId={currentStepId}
        restaurant={restaurant}
        riderName={riderName}
        etaMinutes={etaMinutes}
      />

      {/* ─── Tracking Timeline ─── */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35, duration: 0.5 }}
        className="glass-panel"
        style={{ padding: '28px 24px', marginBottom: 32 }}
      >
        <div
          style={{
            fontSize: '0.7rem',
            fontFamily: "'JetBrains Mono', monospace",
            color: 'var(--text-tertiary)',
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            marginBottom: 24,
          }}
        >
          Tracking Timeline
        </div>

        <div style={{ position: 'relative' }}>
          {TIMELINE_STEPS.map((step, i) => {
            const status = getStepStatus(step.id);
            const Icon = step.icon;
            const isLast = i === TIMELINE_STEPS.length - 1;

            /* Colors */
            const dotBg =
              status === 'completed'
                ? 'rgba(16, 185, 129, 0.15)'
                : status === 'active'
                ? 'rgba(255, 82, 0, 0.15)'
                : 'rgba(255, 255, 255, 0.03)';
            const dotBorder =
              status === 'completed'
                ? 'rgba(16, 185, 129, 0.5)'
                : status === 'active'
                ? 'rgba(255, 82, 0, 0.5)'
                : 'rgba(255, 255, 255, 0.08)';
            const dotShadow =
              status === 'active'
                ? '0 0 16px rgba(255, 82, 0, 0.3), 0 0 40px rgba(255, 82, 0, 0.08)'
                : status === 'completed'
                ? '0 0 12px rgba(16, 185, 129, 0.2)'
                : 'none';
            const iconColor =
              status === 'completed'
                ? 'var(--accent-emerald)'
                : status === 'active'
                ? 'var(--accent-swiggy)'
                : 'var(--text-tertiary)';
            const labelColor =
              status === 'completed'
                ? 'var(--text-primary)'
                : status === 'active'
                ? 'var(--accent-swiggy)'
                : 'var(--text-tertiary)';

            /* Connector line between steps */
            const lineFill =
              i < currentIdx
                ? 'var(--accent-emerald)'
                : i === currentIdx
                ? 'linear-gradient(to bottom, var(--accent-emerald), rgba(255,255,255,0.06))'
                : 'rgba(255, 255, 255, 0.06)';

            return (
              <motion.div
                key={step.id}
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.4 + i * 0.08, duration: 0.4 }}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 16,
                  position: 'relative',
                  paddingBottom: isLast ? 0 : 32,
                }}
              >
                {/* Vertical connector line */}
                {!isLast && (
                  <div
                    style={{
                      position: 'absolute',
                      left: 19,
                      top: 40,
                      bottom: 0,
                      width: 2,
                      background: lineFill,
                      borderRadius: 1,
                    }}
                  />
                )}

                {/* Dot indicator */}
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: dotBg,
                    border: `1.5px solid ${dotBorder}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    boxShadow: dotShadow,
                    transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
                    animation: status === 'active' ? 'node-pulse 2s ease-in-out infinite' : 'none',
                    position: 'relative',
                    zIndex: 1,
                  }}
                >
                  <Icon size={18} color={iconColor} />
                </div>

                {/* Label + time */}
                <div style={{ flex: 1, paddingTop: 8 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '0.875rem',
                        fontWeight: status === 'active' ? 600 : 500,
                        color: labelColor,
                        transition: 'color 0.3s',
                      }}
                    >
                      {step.label}
                    </span>

                    {stepTimes[step.id] && (
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontFamily: "'JetBrains Mono', monospace",
                          color:
                            status === 'completed'
                              ? 'rgba(16, 185, 129, 0.5)'
                              : 'var(--text-tertiary)',
                        }}
                      >
                        {stepTimes[step.id]}
                      </span>
                    )}
                  </div>

                  {/* Active step sub-label */}
                  {status === 'active' && step.id === 'preparing' && (
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: 4 }}>
                      Your food is being prepared fresh
                    </p>
                  )}
                  {status === 'active' && step.id === 'on_the_way' && riderName && (
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: 4 }}>
                      {riderName} is heading your way
                    </p>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      </motion.div>

      {/* ─── Order Summary Card ─── */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5, duration: 0.5 }}
        className="glass-panel"
        style={{ padding: '24px', marginBottom: 32 }}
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
          Order Summary
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Restaurant */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Restaurant</span>
            <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)' }}>
              {restaurant}
            </span>
          </div>

          <div
            style={{
              height: 1,
              background: 'rgba(255, 255, 255, 0.04)',
            }}
          />

          {/* Item */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Item</span>
            <span style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--text-primary)' }}>
              {item}
            </span>
          </div>

          <div
            style={{
              height: 1,
              background: 'rgba(255, 255, 255, 0.04)',
            }}
          />

          {/* Amount */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Amount</span>
            <span
              style={{
                fontSize: '1rem',
                fontWeight: 700,
                background: 'var(--gradient-swiggy)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
              }}
            >
              ₹{amount.toFixed(2)}
            </span>
          </div>
        </div>
      </motion.div>

      {/* ─── Refresh indicator ─── */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.6 }}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          marginBottom: 24,
        }}
      >
        <RefreshCw
          size={12}
          color="var(--text-tertiary)"
          style={{
            animation: isRefreshing ? 'spin 1s linear infinite' : 'none',
          }}
        />
        <span
          style={{
            fontSize: '0.7rem',
            fontFamily: "'JetBrains Mono', monospace",
            color: 'var(--text-tertiary)',
          }}
        >
          Last updated {lastRefresh.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          {' · '}Auto-refresh 30s
        </span>
      </motion.div>

      {/* ─── New Order Button ─── */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.7, duration: 0.4 }}
        style={{ textAlign: 'center' }}
      >
        <button
          className="btn-primary"
          onClick={onNewOrder}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '14px 36px',
            fontSize: '0.9rem',
          }}
        >
          <Package size={16} />
          Place New Order
        </button>
      </motion.div>
    </div>
  );
};

export default OrderTracking;
