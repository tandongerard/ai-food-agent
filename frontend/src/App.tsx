import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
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
import ProfileMenu from './components/ProfileMenu';
import InstamartSummary from './components/InstamartSummary';
import InstamartTracker from './components/InstamartTracker';
import InstamartAP2Modal from './components/InstamartAP2Modal';
import InstamartOrderHistory from './components/InstamartOrderHistory';
import CouponSelector from './components/CouponSelector';
import RestaurantSelector from './components/RestaurantSelector';
import AgentChat from './components/AgentChat';
import DishInfographic from './components/DishInfographic';
import { MapPin, ChefHat, Search, Target, LayoutDashboard, Clock, History, FileText, ChevronRight, CheckCircle2, ChevronDown, CheckCircle, LogIn, AlertTriangle } from 'lucide-react';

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
  availablePaymentMethods?: Array<{ name: string; type: 'UPI' | 'QR' | 'Cash'; intentApp?: string }>;
  coupon?: string | null;
  discount?: number;
  toPay?: number;
  subtotal?: number;
  deliveryFee?: number;
  taxes?: number;
  scheduled?: boolean;
  paymentNote?: string;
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
  subtotal?: number;
  deliveryFee?: number;
  taxes?: number;
  coupon?: string | null;
  discount?: number;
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

const DEFAULT_HERO_IMAGES = [
  '/hero/margherita_pizza.png',
  '/hero/butter_paneer.png',
  '/hero/masala_dosa.png',
  '/hero/cappuccino.png',
  '/hero/pad_thai.png',
  '/hero/chicken_biryani.png',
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
  const [paymentPendingInfo, setPaymentPendingInfo] = useState<any | null>(null);
  const paymentPendingRef = useRef<any | null>(null);
  useEffect(() => { paymentPendingRef.current = paymentPendingInfo; }, [paymentPendingInfo]);
  const [verificationSteps, setVerificationSteps] = useState<Array<{ label: string; status: 'waiting' | 'processing' | 'success' }>>(VERIFICATION_STEPS);
  const [authenticated, setAuthenticated] = useState(false);
  const [showVariantError, setShowVariantError] = useState(false);
  const [blockedError, setBlockedError] = useState<string | null>(null);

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
  
  // Profile & Settings
  const [showProfile, setShowProfile] = useState(false);
  const [isLiveFire, setIsLiveFire] = useState(false);
  const [instamartCart, setInstamartCart] = useState<any>(null);
  const [showInstamartTracker, setShowInstamartTracker] = useState(false);
  const [instamartTrackerData, setInstamartTrackerData] = useState<any>(null);
  const [showInstamartHistory, setShowInstamartHistory] = useState(false);

  // Dish infographic state
  const [dishVisualUrl, setDishVisualUrl] = useState<string | null>(null);
  const [dishVisualName, setDishVisualName] = useState<string | null>(null);
  const [heroImages, setHeroImages] = useState<string[]>([]);

  // Hero carousel state
  const [currentImageIdx, setCurrentImageIdx] = useState(0);
  const activeHeroImages = heroImages.length > 0 ? heroImages : DEFAULT_HERO_IMAGES;

  const isActive = status !== 'idle';
  const isPipeline = isActive && !showTracking;

  useEffect(() => {
    if (isActive || activeHeroImages.length <= 1) return;
    const interval = setInterval(() => {
      setCurrentImageIdx(prev => (prev + 1) % activeHeroImages.length);
    }, 6000);
    return () => clearInterval(interval);
  }, [isActive, activeHeroImages.length]);

  /* ─── Auth check ─── */
  const checkAuth = useCallback(async () => {
    try {
      // Fetch directive-aware hero images regardless of auth
      fetch('/api/hero-images').then(r => r.json()).then(d => {
        console.log('[App] Initial mount hero images fetch:', d.images);
        if (d.images && Array.isArray(d.images)) setHeroImages(d.images);
      }).catch(err => console.error('[App] Error in initial mount hero images fetch:', err));

      const res = await fetch('/api/auth/status');
      const data = await res.json();
      setAuthenticated(data.authenticated);
      if (data.authenticated) {
        fetch('/api/orders').then(r => r.json()).then(setOrders).catch(() => {});
      }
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
      setOrders([]); // Clear history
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

  /* ─── AP2 Verification Ceremony Animation ─── */
  const runVerificationAnimation = useCallback(async () => {
    const steps = VERIFICATION_STEPS.map(s => ({ ...s } as { label: string; status: 'waiting' | 'processing' | 'success' }));
    setVerificationSteps([...steps]);
    for (let i = 0; i < steps.length; i++) {
      steps[i] = { ...steps[i], status: 'processing' };
      setVerificationSteps([...steps]);
      await new Promise(r => setTimeout(r, 800));
      steps[i] = { ...steps[i], status: 'success' };
      setVerificationSteps([...steps]);
      await new Promise(r => setTimeout(r, 300));
    }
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

        case 'pipeline_error':
          if (data.error) {
            setBlockedError(data.error);
          }
          break;

        case 'log':
          if (data.message && data.message.includes("items may require variant/addon selection")) {
            setShowVariantError(true);
          }
          if (data.message && (data.message.includes("Order blocked:") || data.message.includes("Pipeline failed:"))) {
            setBlockedError(data.message.replace(/^(?:[SYS] )?(?:Order blocked:|Pipeline failed:)\s*/i, ''));
          }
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

        case 'dish_visual':
          if (data.data?.imageUrl) {
            // Preload so the crossfade only starts once the image is ready
            const url = data.data.imageUrl;
            const dishName = data.data.dishName || null;
            const img = new Image();
            img.onload = () => {
              setDishVisualUrl(url);
              setDishVisualName(dishName);
            };
            img.src = url;
          }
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

        case 'ap2_required': {
          const ap2Payload = data.data;
          setPaymentPendingInfo(null);
          // Give the dish image card a moment on screen before the modal covers it
          setTimeout(() => {
            setAP2Data(ap2Payload);
            setShowAP2(true);
          }, 3000);
          break;
        }

        case 'payment_pending':
          setIsApproving(false);
          setPaymentPendingInfo(data.data);
          // Reopen the modal — 'placing_order' state change closes it before this arrives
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
          setPaymentPendingInfo(null);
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

        case 'order_placed': {
          setOrders(prev => [data.data, ...prev]);
          const finishOrderPlaced = () => {
            setShowAP2(false);
            setIsApproving(false);
            setPaymentPendingInfo(null);
            setOrderData({
              orderId: data.data?.orderId || '',
              restaurant: selectedRestaurant?.name || data.data?.restaurant || '',
              item: ap2Data?.item || data.data?.item || '',
              amount: data.data?.total || ap2Data?.amount || 0,
              eta: data.data?.eta || selectedRestaurant?.deliveryTime || 30,
              subtotal: data.data?.subtotal,
              deliveryFee: data.data?.deliveryFee,
              taxes: data.data?.taxes,
              coupon: data.data?.coupon,
              discount: data.data?.discount,
            });
          };
          if (paymentPendingRef.current) {
            // QR/UPI flow: payment just succeeded — run the AP2 verification
            // ceremony now, then reveal the success screen.
            setPaymentPendingInfo(null);
            setIsApproving(true);
            runVerificationAnimation().then(finishOrderPlaced);
          } else {
            finishOrderPlaced();
          }
          break;
        }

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
    setDishVisualUrl(null);
    setDishVisualName(null);
    setVerificationSteps(VERIFICATION_STEPS);
    setShowCoupons(false);
    setCoupons([]);
    setCouponResult(null);
    setShowTracking(false);
    setOrderData(null);
    setShowCartSummary(false);
    setCartReadyData(null);
    setDishVisualUrl(null);
    setDishVisualName(null);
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
  const handleAP2Approve = async (selectedPaymentOption?: any) => {
    setIsApproving(true);
    setPaymentPendingInfo(null);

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

    const isPayFirst = selectedPaymentOption?.type === 'QR' || selectedPaymentOption?.type === 'UPI';
    if (isPayFirst) {
      // Payment-first flow: get the QR / UPI intent on screen as fast as
      // possible. The AP2 verification ceremony runs after payment succeeds.
      setVerificationSteps([{
        label: selectedPaymentOption.type === 'QR' ? 'Generating payment QR…' : 'Preparing UPI payment…',
        status: 'processing',
      }]);
    } else {
      await runVerificationAnimation();
    }
    try {
      await fetch('/api/ap2-authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approve: true,
          imData: instamartAP2Data,
          paymentOption: selectedPaymentOption
        }),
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
    setDishVisualUrl(null);
    setDishVisualName(null);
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
    <div className="min-h-screen bg-background relative text-on-surface overflow-hidden">
      <div className="mesh-gradient" />

      {/* ─── Global Full-Page Hero Background Image Carousel ─── */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <AnimatePresence mode="sync">
          <motion.div
            key={currentImageIdx}
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.18 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.5, ease: 'easeInOut' }}
          >
            <motion.img
              src={activeHeroImages[currentImageIdx]}
              alt=""
              className="w-full h-full object-cover"
              animate={{
                scale: [1.08, 1],
                x: [currentImageIdx % 2 === 0 ? 15 : -15, 0],
                y: [currentImageIdx % 2 === 0 ? -10 : 10, 0],
              }}
              transition={{
                duration: 12,
                ease: 'easeInOut',
              }}
            />
          </motion.div>
        </AnimatePresence>
        {/* Dark overlay to keep text readable */}
        <div className="absolute inset-0 bg-gradient-to-b from-[var(--bg-void)]/60 via-[var(--bg-void)]/40 to-[var(--bg-void)]/80 z-10" />
      </div>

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
        onOpenProfile={() => setShowProfile(true)}
      />

      <main className="pt-24 px-8 h-screen flex gap-6 pb-20 z-10">
        {/* Left Panel: Conversational UI */}
        <section className={`transition-all duration-500 ease-in-out flex-col h-full relative ${isActive ? 'w-full md:w-[400px] lg:w-[450px] flex shrink-0' : 'w-full flex max-w-4xl mx-auto'}`}>
          <div className={`${isActive ? 'glass-panel shadow-2xl' : 'glass-panel-landing shadow-md'} rounded-3xl flex-1 flex flex-col p-8 overflow-hidden`}>
            {!isPipeline && !showTracking && !showCartSummary && !showFeastSummary && !showFeastTracker && !instamartCart && !showInstamartTracker ? (
              <HeroInput 
                onSend={handleSend} 
                isActive={false} 
                heroImages={activeHeroImages} 
                currentImageIdx={currentImageIdx}
                setCurrentImageIdx={setCurrentImageIdx}
              />
            ) : (
              <div className="flex-1 flex flex-col overflow-hidden gap-4">
                <div className="flex-1 overflow-y-auto scrollbar-hide p-4 bg-black/20 rounded-2xl border border-white/5">
                  <ExecutionTrace logs={logs} toolCalls={toolCalls} isActive={isPipeline} />
                </div>
                {showTracking && orderData && (
                  <div className="mt-2 shrink-0">
                    <AgentChat orderId={orderData.orderId} isVisible={true} />
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Right Panel: HUD & Cart */}
        {isActive && (
          <aside className="flex-1 flex flex-col h-full overflow-hidden animate-fade-in relative">
            {/* ─── Dish Visual Background (cinematic blur) ─── */}
            <AnimatePresence>
              {isActive && dishVisualUrl && (
                <motion.div
                  key={dishVisualUrl}
                  initial={{ opacity: 0, scale: 1.04 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 1.5, ease: "easeInOut" }}
                  className="absolute inset-0 z-0 overflow-hidden rounded-3xl pointer-events-none"
                  style={{
                    backgroundImage: `linear-gradient(to top, rgba(6, 8, 13, 1) 0%, rgba(6, 8, 13, 0.75) 40%, rgba(6, 8, 13, 0.2) 100%), url('${dishVisualUrl}')`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    backgroundRepeat: 'no-repeat',
                  }}
                />
              )}
            </AnimatePresence>

            {/* ─── Pipeline Content (overlaid on visual) ─── */}
            <div className="relative z-10 flex flex-col gap-6 h-full overflow-y-auto scrollbar-hide pb-20">
            {/* ─── Dish Image Card (real item photo from the Swiggy cart) ─── */}
            <AnimatePresence>
              {isPipeline && dishVisualUrl && !showTracking && !showCartSummary && (
                <motion.div
                  key={dishVisualUrl}
                  initial={{ opacity: 0, y: 20, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                  className="glass-panel rounded-3xl overflow-hidden shadow-2xl relative shrink-0"
                >
                  <img
                    src={dishVisualUrl}
                    alt={dishVisualName || 'Your order'}
                    className="w-full h-48 object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent pointer-events-none" />
                  {dishVisualName && (
                    <div className="absolute bottom-3 left-4 right-4">
                      <span className="text-white font-bold text-base drop-shadow-lg">{dishVisualName}</span>
                      <span className="block text-[10px] text-white/70 uppercase tracking-wider mt-0.5">Added to cart</span>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {isPipeline && !showTracking && !showCartSummary && !showFeastSummary && !showFeastTracker && !instamartCart && !showInstamartTracker && (
              <div className="glass-panel rounded-3xl p-6 shadow-2xl bg-void/50 backdrop-blur-md">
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
              </div>
            )}

            {showCartSummary && cartReadyData && (
              <div className="glass-panel rounded-3xl p-6 shadow-2xl bg-void/50 backdrop-blur-md">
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

            {showFeastSummary && feastCartOrders.length > 0 && (
              <div className="glass-panel rounded-3xl p-6 shadow-2xl bg-void/50 backdrop-blur-md">
                <FeastSummary orders={feastCartOrders} grandTotal={feastGrandTotal} onNewOrder={handleNewOrder} />
              </div>
            )}

            {showFeastTracker && feastTrackerOrders.length > 0 && (
              <div className="glass-panel rounded-3xl p-6 shadow-2xl bg-void/50 backdrop-blur-md">
                <FeastTracker orders={feastTrackerOrders} grandTotal={feastGrandTotal} alignedEta={feastAlignedEta} onNewOrder={handleNewOrder} />
              </div>
            )}

            {instamartCart && !showInstamartTracker && (
              <div className="glass-panel rounded-3xl p-6 shadow-2xl bg-void/50 backdrop-blur-md">
                <InstamartSummary cart={instamartCart} onNewOrder={handleNewOrder} />
              </div>
            )}

            {showInstamartTracker && instamartTrackerData && (
              <div className="glass-panel rounded-3xl p-6 shadow-2xl bg-void/50 backdrop-blur-md">
                <InstamartTracker order={instamartTrackerData} onNewOrder={handleNewOrder} />
              </div>
            )}

            {showTracking && orderData && (
              <div className="glass-panel rounded-3xl p-6 shadow-2xl bg-void/50 backdrop-blur-md">
                <OrderTracking
                  orderId={orderData.orderId}
                  restaurant={orderData.restaurant}
                  item={orderData.item}
                  amount={orderData.amount}
                  eta={orderData.eta}
                  subtotal={orderData.subtotal}
                  deliveryFee={orderData.deliveryFee}
                  taxes={orderData.taxes}
                  coupon={orderData.coupon}
                  discount={orderData.discount}
                  onNewOrder={handleNewOrder}
                />
              </div>
            )}
            </div>
          </aside>
        )}
      </main>

      {/* Disclaimer */}
      <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-50 text-on-surface-variant/30 text-[9px] font-medium tracking-wider uppercase">
        Disclaimer : items which may require variant/addon selection is coming soon..
      </div>

      {/* Developer Credit */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 text-on-surface-variant/50 text-[10px] font-medium tracking-wide transition-all">
        <span>Developed by Tandon Hawes</span>
        <span className="w-1 h-1 rounded-full bg-white/10 mx-0.5"></span>
        <a 
          href="https://www.linkedin.com/in/tandonhawes/" 
          target="_blank" 
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 text-[#0a66c2] hover:brightness-125 transition-all group"
        >
          <svg className="w-3 h-3 group-hover:scale-110 transition-transform fill-current" viewBox="0 0 24 24">
            <path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z"/>
          </svg>
          <span>Connect</span>
        </a>
      </div>

      <ProfileMenu 
        isOpen={showProfile} 
        onClose={() => setShowProfile(false)} 
        onLiveFireToggle={(enable) => setIsLiveFire(enable)}
        onSaveDirectives={() => {
          console.log('[App] onSaveDirectives triggered. Refetching hero images...');
          fetch('/api/hero-images')
            .then(r => r.json())
            .then(d => {
              console.log('[App] Refetched hero images successfully:', d.images);
              if (d.images && Array.isArray(d.images)) {
                setHeroImages(d.images);
                setCurrentImageIdx(0);
              }
            })
            .catch(err => console.error('[App] Error refetching hero images:', err));
        }}
      />

      {/* AI Pulse Orb */}
      <div className="fixed bottom-12 right-12 w-32 h-32 pointer-events-none z-50">
        <div className={`absolute inset-0 rounded-full blur-[40px] animate-pulse ${isLiveFire ? 'bg-red-500/20' : 'bg-primary/20'}`}></div>
        <div className={`absolute inset-4 rounded-full blur-[20px] animate-pulse ${isLiveFire ? 'bg-red-500/10' : 'bg-secondary/10'}`} style={{ animationDelay: '1s' }}></div>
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
          availablePaymentMethods={ap2Data?.availablePaymentMethods}
          paymentNote={ap2Data?.paymentNote}
          paymentPendingInfo={paymentPendingInfo}
          subtotal={ap2Data?.subtotal}
          deliveryFee={ap2Data?.deliveryFee}
          taxes={ap2Data?.taxes}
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

      {/* Variant Error Modal */}
      <AnimatePresence>
        {showVariantError && (
          <motion.div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowVariantError(false)}
          >
            <motion.div
              className="bg-surface p-8 rounded-3xl max-w-sm w-full text-center shadow-2xl border border-white/10"
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-16 h-16 rounded-full bg-red-500/20 text-red-500 flex items-center justify-center mx-auto mb-5 shadow-inner border border-red-500/30">
                <AlertTriangle className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-ink-primary mb-3">Variant Selection</h3>
              <p className="text-sm text-on-surface-variant mb-8 leading-relaxed">
                Items which may require variant/addon selection is coming soon. Try another item.
              </p>
              <button
                className="w-full py-3 rounded-xl bg-primary text-white font-medium transition-all shadow-glow-sm hover:brightness-110"
                onClick={() => setShowVariantError(false)}
              >
                Got it
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Directive Violation Modal */}
      <AnimatePresence>
        {blockedError && (
          <motion.div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setBlockedError(null)}
          >
            <motion.div
              className="bg-surface p-8 rounded-3xl max-w-sm w-full text-center shadow-2xl border border-white/10"
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-16 h-16 rounded-full bg-red-500/20 text-red-500 flex items-center justify-center mx-auto mb-5 shadow-inner border border-red-500/30">
                <AlertTriangle className="w-8 h-8 animate-pulse" />
              </div>
              <h3 className="text-xl font-bold text-ink-primary mb-3">Order Blocked</h3>
              <p className="text-sm text-on-surface-variant mb-8 leading-relaxed">
                {blockedError}
              </p>
              <button
                className="w-full py-3 rounded-xl bg-primary text-white font-medium transition-all shadow-glow-sm hover:brightness-110"
                onClick={() => setBlockedError(null)}
              >
                Dismiss
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default App;
