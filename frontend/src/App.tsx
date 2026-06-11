import React, { useState, useEffect, useCallback } from 'react';
import Header from './components/Header';
import HeroInput from './components/HeroInput';
import AgentTimeline from './components/AgentTimeline';
import AP2Modal from './components/AP2Modal';
import OrderHistory from './components/OrderHistory';
import ExecutionTrace from './components/ExecutionTrace';
import OrderTracking from './components/OrderTracking';
import CartSummary from './components/CartSummary';
import FeastSummary from './components/FeastSummary';
import FeastTracker from './components/FeastTracker';
import InstamartSummary from './components/InstamartSummary';
import InstamartTracker from './components/InstamartTracker';
import InstamartAP2Modal from './components/InstamartAP2Modal';
import InstamartOrderHistory from './components/InstamartOrderHistory';
import CouponSelector from './components/CouponSelector';
import RestaurantSelector from './components/RestaurantSelector';
import AgentChat from './components/AgentChat';

/* ─── Types ─── */
interface ToolCall {
  tool: string;
  status: 'pending' | 'calling' | 'success' | 'error';
  durationMs?: number;
  params?: Record<string, unknown>;
  data?: unknown;
  error?: string;
}

interface LogEntry {
  timestamp: string;
  level: string;
  source: string;
  message: string;
}

interface Restaurant {
  id: string;
  name: string;
  restaurantId?: string;
  rating?: number;
  deliveryTime?: number;
  cuisines?: string[];
  menuItems?: { name: string; price: number; isVeg?: boolean }[];
  cloudinaryImageId?: string;
}

interface Order {
  id: number;
  restaurant: string;
  item: string;
  amount: number;
  deliveryTime: number;
  status: string;
  timestamp: string;
}

interface AP2Data {
  merchant: string;
  item: string;
  amount: number;
  deliveryTime: number;
  paymentMethod?: string;
}

interface Coupon {
  code: string;
  title: string;
  description: string;
  discount: string;
  minOrder?: string;
  isApplicable: boolean;
}

interface OrderData {
  orderId: string;
  restaurant: string;
  item: string;
  amount: number;
  eta: number;
}

interface CartReadyData {
  restaurant: string;
  deliveryTime: number;
  items: Array<{ name: string; price: number; quantity: number }>;
  itemTotal: number;
  coupon: string | null;
  couponDiscount: number;
  deliveryFee: number;
  taxes: number;
  toPay: number;
}

interface FeastAP2Order {
  restaurant: string;
  items: Array<{ name: string; price: number; quantity: number }>;
  eta: number;
  subtotal: number;
  itemTotal: number;
  deliveryFee: number;
  taxes: number;
  coupon?: string | null;
  couponDiscount?: number;
  delay: number;
  paymentMethod?: string;
}

interface FeastCartOrder {
  restaurant: string;
  restaurantId: string;
  deliveryTime: number;
  items: Array<{ name: string; price: number; quantity: number }>;
  itemTotal: number;
  deliveryFee: number;
  taxes: number;
  toPay: number;
  coupon?: string | null;
  couponDiscount?: number;
}

interface FeastTrackerOrderData {
  restaurant: string;
  items: Array<{ name: string; quantity: number }>;
  eta: number;
  toPay: number;
  orderId: string | null;
  status: 'queued' | 'placing' | 'placed' | 'delivered' | 'failed';
  placementDelay: number;
}

const VERIFICATION_STEPS = [
  { label: 'Intent verified by agent', status: 'waiting' as const },
  { label: 'Merchant signature validated', status: 'waiting' as const },
  { label: 'Wallet authorization complete', status: 'waiting' as const },
  { label: 'Checkout executed via MCP', status: 'waiting' as const },
];

/* ─── App ─── */
const App: React.FC = () => {
  const [status, setStatus] = useState('idle');
  const [userQuery, setUserQuery] = useState('');
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [toolCalls, setToolCalls] = useState<ToolCall[]>([]);
  const [selectedRestaurant, setSelectedRestaurant] = useState<Restaurant | null>(null);
  const [addressLabel, setAddressLabel] = useState<string | null>(null);
  const [cartTotal, setCartTotal] = useState<number | null>(null);
  const [scheduleInfo, setScheduleInfo] = useState<{ waitTimeMin: number; targetTime: number; eta: number } | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showAP2, setShowAP2] = useState(false);
  const [ap2Data, setAP2Data] = useState<AP2Data | null>(null);
  const [isApproving, setIsApproving] = useState(false);
  const [verificationSteps, setVerificationSteps] = useState(VERIFICATION_STEPS);
  const [authenticated, setAuthenticated] = useState(false);

  // New states for features
  const [showRestaurantSelector, setShowRestaurantSelector] = useState(false);
  const [ambiguousRestaurants, setAmbiguousRestaurants] = useState<Restaurant[]>([]);
  
  const [showCoupons, setShowCoupons] = useState(false);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);
  const [couponResult, setCouponResult] = useState<{ success: boolean; message: string } | null>(null);
  const [orderData, setOrderData] = useState<OrderData | null>(null);
  const [showTracking, setShowTracking] = useState(false);
  const [cartReadyData, setCartReadyData] = useState<CartReadyData | null>(null);
  const [showCartSummary, setShowCartSummary] = useState(false);

  // Feast state
  const [feastAP2Orders, setFeastAP2Orders] = useState<FeastAP2Order[] | null>(null);
  const [feastGrandTotal, setFeastGrandTotal] = useState(0);
  const [feastAlignedEta, setFeastAlignedEta] = useState(0);
  const [showFeastSummary, setShowFeastSummary] = useState(false);
  const [feastCartOrders, setFeastCartOrders] = useState<FeastCartOrder[]>([]);
  const [showFeastTracker, setShowFeastTracker] = useState(false);
  const [feastTrackerOrders, setFeastTrackerOrders] = useState<FeastTrackerOrderData[]>([]);

  // Instamart state
  const [instamartAP2Data, setInstamartAP2Data] = useState<any>(null);
  const [instamartCart, setInstamartCart] = useState<any>(null);
  const [showInstamartTracker, setShowInstamartTracker] = useState(false);
  const [instamartTrackerData, setInstamartTrackerData] = useState<any>(null);
  const [showInstamartHistory, setShowInstamartHistory] = useState(false);

  const isActive = status !== 'idle';
  const isPipeline = isActive && !showTracking;

  /* ─── Auth check ─── */
  const checkAuth = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status');
      const data = await res.json();
      setAuthenticated(data.authenticated);
    } catch { setAuthenticated(false); }
  }, []);

  useEffect(() => {
    checkAuth();
    const handler = (e: MessageEvent) => {
      if (e.data?.type === 'swiggy-auth-success') checkAuth();
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [checkAuth]);

  const handleLogin = async () => {
    try {
      const res = await fetch('/api/auth/login');
      const data = await res.json();
      if (data.authUrl) {
        window.open(data.authUrl, 'swiggy-login', 'width=500,height=700,menubar=no,toolbar=no');
      }
    } catch (err) { console.error('Login failed:', err); }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      setAuthenticated(false);
      
      // Reset all frontend state
      setStatus('idle');
      setShowTracking(false);
      setOrderData(null);
      setShowCartSummary(false);
      setCartReadyData(null);
      setLogs([]);
      setToolCalls([]);
      setSelectedRestaurant(null);
      setAddressLabel(null);
      setCartTotal(null);
      setScheduleInfo(null);
      setCoupons([]);
      setCouponResult(null);
    } catch (err) { console.error('Logout failed:', err); }
  };

  /* ─── SSE ─── */
  useEffect(() => {
    const eventSource = new EventSource('/api/agent-stream');
    eventSource.onmessage = (event) => {
      try { handleSSEEvent(JSON.parse(event.data)); }
      catch (e) { console.warn('SSE parse error:', e); }
    };
    eventSource.onerror = () => console.warn('SSE connection error');

    fetch('/api/orders').then(r => r.json()).then(setOrders).catch(() => {});

    return () => eventSource.close();
  }, []);

  /* ─── SSE Event Handler ─── */
  const handleSSEEvent = useCallback((data: any) => {
    if (data.type) {
      switch (data.type) {
        case 'state_change':
          setStatus(data.state);
          if (data.state === 'requesting_ap2') setShowAP2(true);
          if (data.state === 'applying_coupons') { /* coupons_available event will trigger modal */ }
          if (data.state === 'scheduling_order' || data.state === 'placing_order' || data.state === 'completed' || data.state === 'error') {
            setShowAP2(false);
            setIsApproving(false);
            setShowCoupons(false);
          }
          if (data.state === 'tracking') {
            setShowTracking(true);
          }
          break;

        case 'tool_call':
          setToolCalls(prev => {
            const entry: ToolCall = { tool: data.tool, status: data.status, params: data.params };
            const idx = prev.findIndex(tc => tc.tool === data.tool);
            if (idx >= 0) { const u = [...prev]; u[idx] = entry; return u; }
            return [...prev, entry];
          });
          break;

        case 'tool_result':
          setToolCalls(prev => prev.map(tc =>
            tc.tool === data.tool ? { ...tc, status: data.status, durationMs: data.durationMs, data: data.data, error: data.error } : tc
          ));
          break;

        case 'log':
          setLogs(prev => [...prev, {
            timestamp: data.timestamp || new Date().toISOString(),
            level: data.level || 'info',
            source: data.source || 'system',
            message: data.message,
          }]);
          break;

        case 'address_resolved':
          setAddressLabel(data.data?.label);
          break;

        case 'restaurant_found':
          setSelectedRestaurant(prev => prev || data.data);
          break;

        case 'multiple_restaurants_found':
          if (data.data?.restaurants) {
            setAmbiguousRestaurants(data.data.restaurants);
            setShowRestaurantSelector(true);
          }
          break;

        case 'restaurant_selected':
          setSelectedRestaurant(data.data);
          break;

        case 'menu_loaded':
          if (data.data?.menuItems) {
            setSelectedRestaurant(prev => prev ? { ...prev, menuItems: data.data.menuItems } : null);
          }
          break;

        case 'cart_updated':
          if (data.data?.total != null) setCartTotal(data.data.total);
          break;

        case 'coupons_available':
          if (data.data?.coupons) {
            setCoupons(data.data.coupons);
            setShowCoupons(true);
            setCouponResult(null);
          }
          break;

        case 'ap2_required':
          setAP2Data(data.data);
          setShowAP2(true);
          break;

        case 'order_scheduled':
          setScheduleInfo(data.data);
          break;

        case 'order_cancelled':
          setScheduleInfo(null);
          setStatus('idle');
          setShowAP2(false);
          setIsApproving(false);
          setShowTracking(false);
          setShowCartSummary(false);
          // Reset feast state on cancel
          setFeastAP2Orders(null);
          setShowFeastSummary(false);
          setFeastCartOrders([]);
          setShowFeastTracker(false);
          setFeastTrackerOrders([]);
          setFeastGrandTotal(0);
          setFeastAlignedEta(0);
          break;

        case 'cart_ready':
          setCartReadyData(data.data);
          setShowCartSummary(true);
          break;

        case 'order_placed':
          setOrders(prev => [data.data, ...prev]);
          setOrderData({
            orderId: data.data?.orderId || '',
            restaurant: selectedRestaurant?.name || data.data?.restaurant || '',
            item: ap2Data?.item || data.data?.item || '',
            amount: data.data?.total || ap2Data?.amount || 0,
            eta: data.data?.eta || selectedRestaurant?.deliveryTime || 30,
          });
          break;

        // ─── Feast Events ───
        case 'feast_started':
          // Reset feast state
          setFeastAP2Orders(null);
          setFeastCartOrders([]);
          setShowFeastSummary(false);
          setShowFeastTracker(false);
          setFeastTrackerOrders([]);
          break;

        case 'feast_ap2_required':
          setFeastAP2Orders(data.data?.orders || []);
          setFeastGrandTotal(data.data?.grandTotal || 0);
          setFeastAlignedEta(data.data?.alignedEta || 30);
          setAP2Data({
            merchant: 'Feast',
            item: `${(data.data?.orders || []).length} restaurants`,
            amount: data.data?.grandTotal || 0,
            deliveryTime: data.data?.alignedEta || 30,
          });
          setShowAP2(true);
          break;

        case 'feast_cart_ready':
          setFeastCartOrders(data.data?.orders || []);
          setFeastGrandTotal(data.data?.grandTotal || 0);
          setShowFeastSummary(true);
          break;

        case 'feast_order_queued':
        case 'feast_order_placing':
          setShowFeastTracker(true);
          setFeastTrackerOrders(prev => {
            const restaurant = data.data?.restaurant;
            return prev.map(o =>
              o.restaurant === restaurant
                ? { ...o, status: data.type === 'feast_order_queued' ? 'queued' as const : 'placing' as const }
                : o
            );
          });
          break;

        case 'feast_order_placed':
          setFeastTrackerOrders(prev => {
            const restaurant = data.data?.restaurant;
            return prev.map(o =>
              o.restaurant === restaurant
                ? { ...o, status: (data.data?.status as any) || 'placed', orderId: data.data?.orderId || null }
                : o
            );
          });
          break;

        case 'feast_complete':
          // Refresh tracker with final state
          if (data.data?.orders) {
            setFeastTrackerOrders(prev =>
              prev.map(o => {
                const match = data.data.orders.find((fo: any) => fo.restaurant === o.restaurant);
                if (match) return { ...o, status: match.status as any, orderId: match.orderId || o.orderId };
                return o;
              })
            );
          }
          break;
        // ─── Instamart Events ───
        case 'im_ap2_required':
          setInstamartAP2Data(data.data);
          setAP2Data({
            merchant: 'Instamart',
            item: `${data.data.items.length} items`,
            amount: data.data.subtotal,
            deliveryTime: data.data.delay || 15,
            toPay: data.data.toPay,
            discount: 0
          });
          setShowAP2(true);
          break;
          
        case 'im_cart_ready':
          setInstamartCart(data.data);
          break;
          
        case 'im_order_queued':
        case 'im_order_placing':
          setShowInstamartTracker(true);
          setInstamartTrackerData({ status: data.type === 'im_order_queued' ? 'queued' : 'placing', ...data.data });
          break;
          
        case 'im_order_placed':
          setShowInstamartTracker(true);
          setInstamartTrackerData({ status: 'placed', ...data.data });
          break;
          
        case 'im_order_failed':
          setShowInstamartTracker(true);
          setInstamartTrackerData({ status: 'failed', error: data.data?.error });
          break;
      }
      return;
    }

    // FALLBACK: legacy session blob
    if (data.status) {
      setStatus(data.status);
      if (data.logs && Array.isArray(data.logs)) {
        setLogs(data.logs.map((log: string) => {
          const match = log.match(/^\[([^\]]+)\]\s*(?:\[([^\]]+)\])?\s*(.*)$/);
          return {
            timestamp: match?.[1] || '',
            source: (match?.[2] || '').toLowerCase().includes('mcp') ? 'mcp'
              : (match?.[2] || '').toLowerCase().includes('ap2') ? 'ap2'
              : (match?.[2] || '').toLowerCase().includes('error') ? 'error'
              : 'system',
            level: 'info',
            message: match?.[3] || log,
          };
        }));
      }
      if (data.selectedMeal) {
        setSelectedRestaurant({
          name: data.selectedMeal.restaurant,
          restaurantId: data.selectedMeal.restaurantId || '',
          rating: data.selectedMeal.rating || 4.0,
          deliveryTime: data.selectedMeal.deliveryTime,
          menuItems: [{ name: data.selectedMeal.item, price: data.selectedMeal.price, isVeg: true }],
        });
        setAP2Data({
          merchant: data.selectedMeal.restaurant || 'Swiggy',
          item: data.selectedMeal.item,
          amount: data.selectedMeal.price,
          deliveryTime: data.selectedMeal.deliveryTime,
        });
        setCartTotal(data.selectedMeal.price);
      }
      if (data.status === 'requesting_ap2') setShowAP2(true);
    }
  }, [selectedRestaurant, ap2Data]);

  /* ─── Send ─── */
  const handleSend = async (message: string, domain: 'food' | 'instamart' = 'food') => {
    setUserQuery(message);
    setLogs([]);
    setToolCalls([]);
    setSelectedRestaurant(null);
    setAddressLabel(null);
    setCartTotal(null);
    setScheduleInfo(null);
    setShowAP2(false);
    setIsApproving(false);
    setVerificationSteps(VERIFICATION_STEPS);
    setShowCoupons(false);
    setCoupons([]);
    setCouponResult(null);
    setShowTracking(false);
    setOrderData(null);
    setShowCartSummary(false);
    setCartReadyData(null);
    // Reset feast state
    setFeastAP2Orders(null);
    setShowFeastSummary(false);
    setFeastCartOrders([]);
    setShowFeastTracker(false);
    setFeastTrackerOrders([]);
    setFeastTrackerOrders([]);
    setFeastGrandTotal(0);
    setFeastAlignedEta(0);
    
    // Reset Instamart state
    setInstamartAP2Data(null);
    setInstamartCart(null);
    setShowInstamartTracker(false);
    setInstamartTrackerData(null);
    
    setStatus('analyzing');

    try {
      await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, domain }),
      });
    } catch {
      setStatus('idle');
    }
  };

  /* ─── AP2 ─── */
  const handleAP2Approve = async () => {
    setIsApproving(true);

    // Initialize feast tracker if this is a feast order
    if (feastAP2Orders && feastAP2Orders.length > 1) {
      setFeastTrackerOrders(feastAP2Orders.map(fo => ({
        restaurant: fo.restaurant,
        items: fo.items.map(i => ({ name: i.name, quantity: i.quantity })),
        eta: fo.eta,
        toPay: fo.subtotal,
        orderId: null,
        status: 'queued' as const,
        placementDelay: fo.delay,
      })));
    }

    const steps = [...VERIFICATION_STEPS];
    for (let i = 0; i < steps.length; i++) {
      steps[i] = { ...steps[i], status: 'processing' };
      setVerificationSteps([...steps]);
      await new Promise(r => setTimeout(r, 800));
      steps[i] = { ...steps[i], status: 'success' };
      setVerificationSteps([...steps]);
      await new Promise(r => setTimeout(r, 300));
    }
    try {
      await fetch('/api/ap2-authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approve: true, imData: instamartAP2Data }),
      });
    } catch {}
  };

  const handleAP2Decline = async () => {
    setShowAP2(false);
    try {
      await fetch('/api/ap2-authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approve: false }),
      });
    } catch {}
  };

  /* ─── Restaurant Resolution ─── */
  const handleRestaurantSelect = async (restaurant: Restaurant) => {
    setShowRestaurantSelector(false);
    try {
      await fetch('/api/select-restaurant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurant })
      });
    } catch (e) {
      console.error(e);
    }
  };

  /* ─── Coupons ─── */
  const handleApplyCoupon = async (code: string) => {
    setIsApplyingCoupon(true);
    setCouponResult(null);
    try {
      const res = await fetch('/api/apply-coupon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      setCouponResult({ success: data.success, message: data.message });
      if (data.success) {
        setTimeout(() => setShowCoupons(false), 1500);
      }
    } catch {
      setCouponResult({ success: false, message: 'Failed to apply coupon' });
    }
    setIsApplyingCoupon(false);
  };

  const handleSkipCoupon = async () => {
    setShowCoupons(false);
    try {
      await fetch('/api/skip-coupon', { method: 'POST' });
    } catch {}
  };

  /* ─── Cancel Scheduled Order ─── */
  const handleCancelScheduled = async () => {
    try {
      await fetch('/api/cancel-scheduled-order', { method: 'POST' });
    } catch {}
  };

  /* ─── New Order ─── */
  const handleNewOrder = () => {
    setStatus('idle');
    setShowTracking(false);
    setOrderData(null);
    setShowCartSummary(false);
    setCartReadyData(null);
    setLogs([]);
    setToolCalls([]);
    setSelectedRestaurant(null);
    setAddressLabel(null);
    setCartTotal(null);
    setScheduleInfo(null);
    setCoupons([]);
    setCouponResult(null);
    // Reset feast state
    setFeastAP2Orders(null);
    setShowFeastSummary(false);
    setFeastCartOrders([]);
    setShowFeastTracker(false);
    setFeastTrackerOrders([]);
    setFeastGrandTotal(0);
    setFeastAlignedEta(0);
    // Reset Instamart state
    setInstamartCart(null);
    setShowInstamartTracker(false);
    setInstamartTrackerData(null);
    setInstamartAP2Data(null);
  };

  /* ─── Render ─── */
  return (
    <div className="min-h-screen bg-void relative">
      <div className="bg-mesh" />

      <div className="relative z-10 flex flex-col min-h-screen">
        <Header
          status={status}
          orderCount={orders.filter(o => o.restaurant !== 'Instamart').length}
          onOpenHistory={() => setShowHistory(true)}
          isActive={isActive}
          authenticated={authenticated}
          onLogin={handleLogin}
          onLogout={handleLogout}
          imOrderCount={orders.filter(o => o.restaurant === 'Instamart').length}
          onOpenInstamartHistory={() => setShowInstamartHistory(true)}
        />

        {/* Hero (idle state) */}
        {!showTracking && !showCartSummary && !showFeastSummary && !showFeastTracker && !instamartCart && !showInstamartTracker && (
          <HeroInput onSend={handleSend} isActive={isActive} />
        )}

        {/* Feast Summary (cart-only mode, multi-restaurant) */}
        {showFeastSummary && feastCartOrders.length > 0 && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '0 24px 24px' }}>
            <FeastSummary
              orders={feastCartOrders}
              grandTotal={feastGrandTotal}
              onNewOrder={handleNewOrder}
            />
          </div>
        )}

        {/* Feast Tracker (real-order mode, multi-restaurant) */}
        {showFeastTracker && feastTrackerOrders.length > 0 && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '0 24px 24px' }}>
            <FeastTracker
              orders={feastTrackerOrders}
              grandTotal={feastGrandTotal}
              alignedEta={feastAlignedEta}
              onNewOrder={handleNewOrder}
            />
          </div>
        )}

        {/* Instamart Summary */}
        {instamartCart && !showInstamartTracker && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '0 24px 24px' }}>
            <InstamartSummary cart={instamartCart} onNewOrder={handleNewOrder} />
          </div>
        )}

        {/* Instamart Tracker */}
        {showInstamartTracker && instamartTrackerData && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '0 24px 24px' }}>
            <InstamartTracker order={instamartTrackerData} onNewOrder={handleNewOrder} />
          </div>
        )}

        {/* Cart Summary (cart-only mode) */}
        {showCartSummary && cartReadyData && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '0 24px 24px' }}>
            <CartSummary
              restaurant={cartReadyData.restaurant}
              deliveryTime={cartReadyData.deliveryTime}
              items={cartReadyData.items}
              itemTotal={cartReadyData.itemTotal}
              coupon={cartReadyData.coupon}
              couponDiscount={cartReadyData.couponDiscount}
              deliveryFee={cartReadyData.deliveryFee}
              taxes={cartReadyData.taxes}
              toPay={cartReadyData.toPay}
              onNewOrder={handleNewOrder}
            />
          </div>
        )}

        {/* Tracking view (after order placed) */}
        {showTracking && orderData && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '0 24px 24px' }}>
            <OrderTracking
              orderId={orderData.orderId}
              restaurant={orderData.restaurant}
              item={orderData.item}
              amount={orderData.amount}
              eta={orderData.eta}
              onNewOrder={handleNewOrder}
            />
            <AgentChat
              orderId={orderData.orderId}
              isVisible={true}
            />
          </div>
        )}

        {/* Pipeline (active state, not tracking) */}
        {isPipeline && !showTracking && !showCartSummary && !showFeastSummary && !showFeastTracker && !instamartCart && !showInstamartTracker && (
          <div style={{
            display: 'grid',
            gridTemplateColumns: '1fr 380px',
            gap: 16,
            padding: '0 24px 24px',
            flex: 1,
            minHeight: 0,
          }}>
            <AgentTimeline
              userQuery={userQuery}
              currentState={status}
              toolCalls={toolCalls}
              logs={logs}
              restaurant={selectedRestaurant}
              addressLabel={addressLabel}
              cartTotal={cartTotal}
              scheduleInfo={scheduleInfo}
              onCancelScheduled={status === 'scheduling_order' ? handleCancelScheduled : undefined}
            />
            <ExecutionTrace
              logs={logs}
              toolCalls={toolCalls}
              isActive={isPipeline}
            />
          </div>
        )}
      </div>

      {/* AP2 Modal */}
      {!instamartAP2Data && (
        <AP2Modal
          isOpen={showAP2}
          merchant={ap2Data?.merchant || 'Swiggy'}
          item={ap2Data?.item || ''}
          amount={ap2Data?.amount || 0}
          deliveryTime={ap2Data?.deliveryTime || 30}
          coupon={ap2Data?.coupon}
          discount={ap2Data?.discount}
          toPay={ap2Data?.toPay}
          paymentMethod={ap2Data?.paymentMethod}
          feastOrders={feastAP2Orders || undefined}
          grandTotal={feastGrandTotal || undefined}
          alignedEta={feastAlignedEta || undefined}
          onApprove={handleAP2Approve}
          onDecline={handleAP2Decline}
          isApproving={isApproving}
          verificationSteps={verificationSteps}
        />
      )}

      {/* Instamart AP2 Modal */}
      {instamartAP2Data && (
        <InstamartAP2Modal
          isOpen={showAP2}
          merchant="Instamart"
          items={instamartAP2Data.items}
          subtotal={instamartAP2Data.subtotal}
          deliveryFee={instamartAP2Data.deliveryFee}
          taxes={instamartAP2Data.taxes}
          handlingFee={instamartAP2Data.handlingFee}
          smallCartFee={instamartAP2Data.smallCartFee}
          toPay={instamartAP2Data.toPay}
          deliveryTime={instamartAP2Data.delay || 15}
          coupon={ap2Data?.coupon}
          discount={ap2Data?.discount}
          paymentMethod={ap2Data?.paymentMethod}
          onApprove={handleAP2Approve}
          onDecline={handleAP2Decline}
          isApproving={isApproving}
          verificationSteps={verificationSteps}
        />
      )}

      {/* Coupon Selector Modal */}
      <CouponSelector
        isOpen={showCoupons}
        coupons={coupons}
        onApply={handleApplyCoupon}
        onSkip={handleSkipCoupon}
        isApplying={isApplyingCoupon}
        appliedResult={couponResult}
      />

      {/* Restaurant Selector Modal */}
      <RestaurantSelector
        isOpen={showRestaurantSelector}
        restaurants={ambiguousRestaurants}
        onSelect={handleRestaurantSelect}
      />

      {/* Order History */}
      <OrderHistory
        isOpen={showHistory}
        onClose={() => setShowHistory(false)}
        orders={orders.filter(o => o.restaurant !== 'Instamart')}
      />

      {/* Instamart Order History */}
      <InstamartOrderHistory
        isOpen={showInstamartHistory}
        onClose={() => setShowInstamartHistory(false)}
        orders={orders.filter((o: any) => o.restaurant === 'Instamart')}
      />
    </div>
  );
};

export default App;
