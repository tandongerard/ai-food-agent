import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { Database } from 'sqlite3';
import { open } from 'sqlite';
import * as path from 'path';
import * as fs from 'fs';
import {
  SwiggyMCPClient,
  MCPToolCallLog,
  Restaurant,
  MenuItem,
  Cart,
  Coupon,
  PaymentOption,
  parsePaymentOptions,
} from './mcpClient';
import { runInstamartPipeline, executeInstamartOrderAfterAP2 } from './instamartPipeline';
import { SwiggyScraper, ScrapedRestaurant } from './swiggyScraper';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// ─── Database ─────────────────────────────────────────────────────────────────

let db: any;
async function initDb() {
  db = await open({
    filename: path.join(__dirname, '../db.sqlite'),
    driver: Database,
  });

  await db.exec(`
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT,
      restaurant TEXT,
      restaurant_id TEXT,
      item TEXT,
      item_id TEXT,
      amount REAL,
      delivery_fee REAL DEFAULT 0,
      taxes REAL DEFAULT 0,
      total REAL,
      delivery_time INTEGER,
      coupon_code TEXT,
      coupon_discount REAL DEFAULT 0,
      payment_method TEXT DEFAULT 'COD',
      status TEXT,
      eta INTEGER,
      source TEXT DEFAULT 'mcp',
      timestamp TEXT
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );
  `);

  // Migrate: add missing columns if upgrading from old schema
  try {
    await db.exec(`ALTER TABLE orders ADD COLUMN order_id TEXT`);
  } catch (_) {} // column already exists
  try {
    await db.exec(`ALTER TABLE orders ADD COLUMN restaurant_id TEXT`);
  } catch (_) {}
  try {
    await db.exec(`ALTER TABLE orders ADD COLUMN item_id TEXT`);
  } catch (_) {}
  try {
    await db.exec(`ALTER TABLE orders ADD COLUMN delivery_fee REAL DEFAULT 0`);
  } catch (_) {}
  try {
    await db.exec(`ALTER TABLE orders ADD COLUMN taxes REAL DEFAULT 0`);
  } catch (_) {}
  try {
    await db.exec(`ALTER TABLE orders ADD COLUMN total REAL`);
  } catch (_) {}
  try {
    await db.exec(`ALTER TABLE orders ADD COLUMN coupon_code TEXT`);
  } catch (_) {}
  try {
    await db.exec(`ALTER TABLE orders ADD COLUMN coupon_discount REAL DEFAULT 0`);
  } catch (_) {}
  try {
    await db.exec(`ALTER TABLE orders ADD COLUMN payment_method TEXT DEFAULT 'COD'`);
  } catch (_) {}
  try {
    await db.exec(`ALTER TABLE orders ADD COLUMN eta INTEGER`);
  } catch (_) {}
  try {
    await db.exec(`ALTER TABLE orders ADD COLUMN source TEXT DEFAULT 'mcp'`);
  } catch (_) {}
  try {
    await db.exec(`ALTER TABLE orders ADD COLUMN delivery_time INTEGER`);
  } catch (_) {}
}

// ─── MCP Client ───────────────────────────────────────────────────────────────

const USE_MCP = process.env.USE_MCP !== 'false'; // default: true

function getEnableRealOrder(): boolean {
  try {
    const envPath = path.resolve(process.cwd(), '.env');
    if (fs.existsSync(envPath)) {
      const envConfig = dotenv.parse(fs.readFileSync(envPath));
      if (envConfig.ENABLE_REAL_ORDER !== undefined) {
        return envConfig.ENABLE_REAL_ORDER === 'true';
      }
    }
  } catch (err) {
    // fallback
  }
  return process.env.ENABLE_REAL_ORDER === 'true';
}

function getEnableRealInstamartOrder(): boolean {
  try {
    const envPath = path.resolve(process.cwd(), '.env');
    if (fs.existsSync(envPath)) {
      const envConfig = dotenv.parse(fs.readFileSync(envPath));
      if (envConfig.ENABLE_REAL_INSTAMART_ORDER !== undefined) {
        return envConfig.ENABLE_REAL_INSTAMART_ORDER === 'true';
      }
    }
  } catch (err) {
    // fallback
  }
  return process.env.ENABLE_REAL_INSTAMART_ORDER === 'true';
}

function getRealAddress(addressId: string, addresses: any[]): any {
  return addresses.find(a => a.id === addressId);
}

async function resolveAddressForPrompt(client: SwiggyMCPClient, message: string): Promise<any> {
  const addresses = await client.getAddresses();
  if (!addresses || addresses.length === 0) return null;

  let address = null;
  const messageLower = message.toLowerCase();
  const candidates: Array<{ addr: any; label: string; length: number; type: string }> = [];

  for (const addr of addresses) {
    if (addr.annotation) {
      candidates.push({ addr, label: addr.annotation.trim().toLowerCase(), length: addr.annotation.trim().length, type: 'annotation' });
    }
    const contactName = addr.address?.split(',')[0]?.trim();
    if (contactName && contactName.length > 2) {
      candidates.push({ addr, label: contactName.toLowerCase(), length: contactName.length, type: 'contact' });
    }
  }

  candidates.sort((a, b) => b.length - a.length);

  for (const candidate of candidates) {
    const escaped = candidate.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(messageLower)) {
      address = candidate.addr;
      break;
    }
  }

  if (!address) {
    const keywords = ['work', 'office', 'home', 'other'];
    for (const kw of keywords) {
      if (new RegExp(`\\b${kw}\\b`, 'i').test(message)) {
        const found = addresses.find((a: any) => new RegExp(`\\b${kw}\\b`, 'i').test(a.annotation || ''));
        if (found) { address = found; break; }
      }
    }
  }

  if (!address) address = addresses.find((a: any) => /home/i.test(a.annotation || '')) || addresses[0];

  if (activeSession) {
    activeSession.addressId = address.id;
    activeSession.addressLabel = address.annotation ? `${address.annotation} (${address.address})` : address.address;
  }

  return address;
}

const mcpClient = new SwiggyMCPClient(USE_MCP, 'food');
const mcpInstamartClient = new SwiggyMCPClient(USE_MCP, 'im');

// REST fallback scraper (used when MCP is off)
let restScraper: SwiggyScraper | null = null;

// ─── Agent State Machine ──────────────────────────────────────────────────────

type AgentState =
  | 'idle'
  | 'analyzing'
  | 'resolving_address'
  | 'searching_restaurants'
  | 'resolving_restaurant'
  | 'fetching_menu'
  | 'building_cart'
  | 'applying_coupons'
  | 'requesting_ap2'
  | 'scheduling_order'
  | 'placing_order'
  | 'pending_payment'
  | 'tracking'
  | 'completed'
  | 'error';

interface FeastCapturedCart {
  items: Array<{ name: string; price: number; quantity: number }>;
  itemTotal: number;
  deliveryFee: number;
  taxes: number;
  toPay: number;
  paymentMethod: string;
}

interface FeastOrder {
  restaurantQuery: string;
  items: Array<{ name: string; quantity: number }>;
  restaurant: Restaurant | null;
  menuItems: Array<{ id: string; name: string; price: number; quantity: number; variants: any[] }>;
  cartItems: any[];
  capturedCart: FeastCapturedCart | null;
  eta: number;
  orderId: string | null;
  status: 'pending' | 'searching' | 'cart_captured' | 'queued' | 'placing' | 'placed' | 'failed';
  placementDelay: number;
  appliedCoupon: string | null;
  couponDiscount: number;
}

interface AgentSession {
  state: AgentState;
  intent: {
    query: string;
    vegetarianOnly: boolean;
    healthyOnly: boolean;
    budget: number;
    targetDeliveryTimeMin?: number;
    specificRestaurant?: string;
    specificItem?: string;
    quantity?: number;
    items?: Array<{ name: string; quantity: number }>;
  } | null;
  addressId: string | null;
  addressLabel: string | null;
  restaurants: Restaurant[];
  selectedRestaurant: Restaurant | null;
  menuCategories: Array<{ name: string; items: MenuItem[] }>;
  selectedItem: MenuItem | null;
  cart: Cart | null;
  coupons: Coupon[];
  appliedCoupon: string | null;
  couponDiscount: number;
  orderId: string | null;
  orderEta: number | null;
  orderTotal: number | null;
  paymentMethod: string | null;
  intentApp: string | null;
  generateUPIQR: boolean;
  vpa?: string;
  availablePaymentMethods: any[] | null;
  error: string | null;
  feast: {
    enabled: boolean;
    orders: FeastOrder[];
    grandTotal: number;
    alignedEta: number;
  } | null;
}

function freshSession(): AgentSession {
  return {
    state: 'idle',
    intent: null,
    addressId: null,
    addressLabel: null,
    restaurants: [],
    selectedRestaurant: null,
    menuCategories: [],
    selectedItem: null,
    cart: null,
    coupons: [],
    appliedCoupon: null,
    couponDiscount: 0,
    orderId: null,
    orderEta: null,
    orderTotal: null,
    paymentMethod: null,
    intentApp: null,
    generateUPIQR: false,
    availablePaymentMethods: null,
    error: null,
    feast: null,
  };
}

let activeSession: AgentSession = freshSession();

// ─── Scheduled Order Cancellation ─────────────────────────────────────────────

let scheduledOrderAbort: AbortController | null = null;

class OrderCancelledError extends Error {
  constructor() {
    super('ORDER_CANCELLED');
    this.name = 'OrderCancelledError';
  }
}

function cancellableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new OrderCancelledError());
      return;
    }
    const timer = setTimeout(resolve, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new OrderCancelledError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

// ─── SSE Event System ─────────────────────────────────────────────────────────

interface SSEEvent {
  type: string;
  [key: string]: unknown;
}

let sseClients: express.Response[] = [];

function broadcast(event: SSEEvent) {
  const data = JSON.stringify(event);
  const dead: express.Response[] = [];
  for (const client of sseClients) {
    // A write to a half-closed connection throws synchronously and would
    // otherwise abort the calling pipeline (e.g. mid order placement).
    try {
      client.write(`data: ${data}\n\n`);
    } catch {
      dead.push(client);
    }
  }
  if (dead.length > 0) {
    sseClients = sseClients.filter(c => !dead.includes(c));
  }
}

function emitStateChange(state: AgentState) {
  activeSession.state = state;
  broadcast({ type: 'state_change', state });
}

function emitToolCall(tool: string, status: 'calling' | 'success' | 'error', extra: Record<string, unknown> = {}) {
  broadcast({ type: status === 'calling' ? 'tool_call' : 'tool_result', tool, status, ...extra });
}

function emitLog(level: 'info' | 'warn' | 'error', source: string, message: string) {
  broadcast({ type: 'log', level, source, message, timestamp: new Date().toISOString() });
}

function emitDomainEvent(type: string, data: unknown) {
  broadcast({ type, data });
}

// Wire MCP client tool call logging into SSE
mcpClient.setToolCallLogger((log: MCPToolCallLog) => {
  if (log.status === 'calling') {
    emitToolCall(log.tool, 'calling', { params: log.params });
  } else if (log.status === 'success') {
    emitToolCall(log.tool, 'success', { data: log.data, durationMs: log.durationMs });
  } else {
    emitToolCall(log.tool, 'error', { error: log.error, durationMs: log.durationMs });
  }
});

// Also emit a legacy session blob for backwards compatibility
function emitLegacySession() {
  broadcast({
    type: 'session',
    status: activeSession.state,
    selectedMeal: activeSession.selectedItem
      ? {
          restaurant: activeSession.selectedRestaurant?.name || '',
          item: activeSession.selectedItem.name,
          price: activeSession.orderTotal || ((activeSession.selectedItem.price || activeSession.selectedItem.defaultPrice || 0) * (activeSession.intent?.quantity || 1)),
          deliveryTime: activeSession.selectedRestaurant?.deliveryTime || 0,
          restaurantId: activeSession.selectedRestaurant?.id || '',
        }
      : null,
    orderId: activeSession.orderId,
    error: activeSession.error,
  });
}

// ─── Intent Parser ────────────────────────────────────────────────────────────

function parseIntent(message: string): AgentSession['intent'] {
  const isVeg = /\b(veg(?:etarian)?|paneer|dal|saag)\b/i.test(message);
  const isHealthy = /\b(health|fit|salad|low.?cal|diet|keto|protein)\b/i.test(message);

  let budget = 1000; // ₹1000 cap for COD v1
  const budgetMatch = message.match(/(?:under|below|within|max|budget|₹|rs\.?|inr)\s*(\d+)/i);
  if (budgetMatch) budget = Math.min(parseInt(budgetMatch[1], 10), 1000);

  // Extract target delivery time (in minutes)
  let targetDeliveryTimeMin: number | undefined;
  const timeMatch = message.match(/\b(?:in|after)\s+(\d+)\s*(hour|hr|minute|min)s?\b/i);
  if (timeMatch) {
    const amount = parseInt(timeMatch[1], 10);
    const unit = timeMatch[2].toLowerCase();
    targetDeliveryTimeMin = unit.startsWith('hour') || unit.startsWith('hr') ? amount * 60 : amount;
  }

  let specificRestaurant: string | undefined;
  let specificItem: string | undefined;

  // Dynamic extraction based on standard sentence structures
  // 1. Try explicit "order <item> from <restaurant>" pattern
  const orderFromMatch = message.match(/(?:order|get|want|bring)\s+(.+?)\s+(?:from|at)\s+(.+?)(?:\s+to\s+|$)/i);
  if (orderFromMatch) {
    specificItem = orderFromMatch[1].trim();
    specificRestaurant = orderFromMatch[2].trim();
  } else {
    // 2. Try just "...from <restaurant>"
    const fromMatch = message.match(/(?:from|at)\s+(.+?)(?:\s+to\s+|$)/i);
    if (fromMatch) {
      specificRestaurant = fromMatch[1].trim();
    }
    
    // 3. Try just "order <item>"
    const orderMatch = message.match(/(?:order|get|want|bring)\s+(.+?)(?:\s+to\s+|$)/i);
    if (orderMatch && !specificItem) {
      // Don't capture the entire sentence if it's too long, just up to 3 words
      const words = orderMatch[1].trim().split(/\s+/);
      if (words.length <= 4) {
        specificItem = orderMatch[1].trim();
      }
    }
  }

  let quantity: number | undefined;

  // Fallback to specific hardcoded detection ONLY if dynamic extraction failed
  if (!specificRestaurant) {
    const restaurantPatterns: [RegExp, string][] = [
      [/\bthird\s*wave(?:\s*coffee)?\b/i, 'Third Wave Coffee'],
      [/\bstarbucks\b/i, 'Starbucks'],
      [/\bmcdonalds?\b/i, 'McDonalds'],
      [/\bdominos?\b/i, 'Dominos'],
      [/\bkfc\b/i, 'KFC'],
      [/\bsubway\b/i, 'Subway'],
      [/\bbehrouz\b/i, 'Behrouz Biryani'],
      [/\bbox8\b/i, 'Box8'],
      [/\boven\s*story\b/i, 'Oven Story'],
      [/\bparadise\b/i, 'Paradise Biryani'],
      [/\bmeghana\b/i, 'Meghana Foods'],
    ];
    for (const [pattern, name] of restaurantPatterns) {
      if (pattern.test(message)) {
        specificRestaurant = name;
        break;
      }
    }
  }

  if (!specificItem) {
    // No hardcoded item patterns - rely on the cleaned search query below
  }

  // Clean up the message to be a good search query
  let searchQuery = message
    .replace(/\b(order|get|i want|please|from|me|a|an|the|some)\b/gi, '')
    .replace(/\b(to my.*?address|to my.*?home|to my.*?house|to home|to bangalore.*?)\b/gi, '')
    .replace(/\b(?:in|after)\s+\d+\s*(?:hour|hr|minute|min|mins|hours|hrs)s?\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  // If specific item wasn't found, try to extract it from the cleaned query
  if (!specificItem && searchQuery.length > 2) {
    let itemExtract = searchQuery;
    if (specificRestaurant) {
      // Remove the restaurant name from the query to leave just the item
      const safeRest = specificRestaurant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      itemExtract = itemExtract.replace(new RegExp(`\\b${safeRest}\\b`, 'gi'), '').trim();
    }
    if (itemExtract) {
      specificItem = itemExtract;
    }
  }

  let parsedItems: Array<{ name: string; quantity: number }> = [];

  // Extract quantity AFTER specific item is fully determined
  if (specificItem) {
    // Split specificItem by ' and ' or ','
    const chunks = specificItem.split(/\s+and\s+|,/).map(s => s.trim()).filter(s => s.length > 0);
    
    for (const chunk of chunks) {
      let chunkName = chunk;
      let chunkQuantity = 1;
      
      const qtyMatch = chunkName.match(/^(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(.+)$/i);
      if (qtyMatch) {
        const qStr = qtyMatch[1].toLowerCase();
        const numMap: Record<string, number> = {
          'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5,
          'six': 6, 'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10
        };
        chunkQuantity = numMap[qStr] || parseInt(qStr, 10);
        chunkName = qtyMatch[2].trim();
      }
      
      // Strip trailing punctuation (quotes, apostrophes, periods, etc.)
      chunkName = chunkName.replace(/[''".,!?]+$/g, '');
      
      // De-pluralize simple cases like "idlis" -> "idli" to help fuzzy search
      if (chunkName.endsWith('s') && !chunkName.endsWith('ss')) {
        chunkName = chunkName.replace(/s$/i, '');
      }
      
      // Strip trailing punctuation again (in case de-pluralize exposed one, e.g. "idli's" -> "idli'" -> "idli")
      chunkName = chunkName.replace(/[''".,!?]+$/g, '');
      
      parsedItems.push({ name: chunkName, quantity: chunkQuantity });
    }
    
    // For legacy single item fields, use the first item
    if (parsedItems.length > 0) {
      specificItem = parsedItems[0].name;
      quantity = parsedItems[0].quantity;
    }
  }

  // CRITICAL FIX: If we have a specific restaurant, ONLY search for the restaurant name. 
  // Do not include the item in the restaurant search, otherwise Swiggy's algorithm gets confused 
  // and returns highly-rated competitors/ads for the item (e.g. Biryani) instead of the exact restaurant.
  if (specificRestaurant) {
    searchQuery = specificRestaurant;
  } else if (!searchQuery) {
    searchQuery = specificItem || message;
  }

  return {
    query: searchQuery,
    vegetarianOnly: isVeg,
    healthyOnly: isHealthy,
    budget,
    targetDeliveryTimeMin,
    specificRestaurant,
    specificItem,
    quantity,
    items: parsedItems.length > 0 ? parsedItems : undefined,
  };
}

// ─── Vegetarian Constraints Helper ───────────────────────────────────────────

/**
 * Helper to fetch directives from settings db
 */
async function getAgentDirectives(): Promise<string> {
  try {
    const row = await db.get('SELECT value FROM settings WHERE key = ?', ['directives']);
    return row?.value || '';
  } catch (e) {
    console.error('[Directives] Error fetching settings:', e);
    return '';
  }
}

/**
 * Check if the directives require vegetarian-only ordering.
 */
function isVegDirectiveActive(directives: string): boolean {
  return /\b(?:strictly?\s*veg(?:etarian)?|veg(?:etarian)?\s*only|strictly?\s*vegetarian)\b/i.test(directives);
}

/**
 * Validates the user's prompt (message) against vegetarian constraints if active.
 * Throws an Error if a violation is found.
 */
function validatePromptForVeg(message: string, directives: string) {
  if (!isVegDirectiveActive(directives)) return;

  const nonVegKeywords = [
    'chicken', 'mutton', 'beef', 'pork', 'bacon', 'fish', 'prawn', 'prawns', 'shrimp', 'shrimps', 
    'egg', 'eggs', 'meat', 'non-veg', 'nonveg', 'lobster', 'crab', 'crabs', 'seafood', 'pepperoni', 
    'salami', 'sausage', 'sausages', 'duck', 'turkey', 'ham', 'lamb', 'kebab', 'wings', 'steak', 
    'ribs', 'chorizo', 'meatballs'
  ];

  const messageLower = message.toLowerCase();
  for (const kw of nonVegKeywords) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    if (regex.test(messageLower)) {
      const errMsg = `Order blocked: Your agent directives specify "strictly vegetarian", but your prompt contains "${kw}".`;
      throw new Error(errMsg);
    }
  }
}

/**
 * Validates if a restaurant menu contains non-vegetarian items if veg directives are active.
 * Throws an Error if a violation is found.
 */
function validateRestaurantForVeg(restaurantName: string, menuStr: string, directives: string) {
  if (!isVegDirectiveActive(directives)) return;

  const nonVegKeywords = [
    'chicken', 'mutton', 'beef', 'pork', 'bacon', 'fish', 'prawn', 'prawns', 'shrimp', 'shrimps', 
    'egg', 'eggs', 'meat', 'non-veg', 'nonveg', 'lobster', 'crab', 'crabs', 'seafood', 'pepperoni', 
    'salami', 'sausage', 'sausages', 'duck', 'turkey', 'ham', 'lamb', 'kebab', 'wings', 'steak', 
    'ribs', 'chorizo'
  ];

  const lines = menuStr.split('\n');
  for (const line of lines) {
    const itemMatch = line.match(/^(.+?)\s*[—–]\s*₹([\d,.]+).*?\(ID:\s*([^)]+)\)/);
    if (itemMatch) {
      const itemNameLower = itemMatch[1].toLowerCase();
      for (const kw of nonVegKeywords) {
        const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`\\b${escaped}\\b`, 'i');
        if (regex.test(itemNameLower)) {
          if (itemNameLower.includes('eggless') && kw === 'egg') continue;
          if (itemNameLower.includes('egg-less') && kw === 'egg') continue;
          if (itemNameLower.includes('veg chicken') && kw === 'chicken') continue;
          if (itemNameLower.includes('vegetarian chicken') && kw === 'chicken') continue;
          
          const errMsg = `Order blocked: "${restaurantName}" is a non-vegetarian restaurant (found "${itemMatch[1]}" on the menu), which violates your "strictly vegetarian" directive.`;
          throw new Error(errMsg);
        }
      }
    }
  }
}

/**
 * Check if the directives require only 4+ rated restaurants.
 */
function is4PlusRatingDirectiveActive(directives: string): boolean {
  return /\b(?:4\+?\s*(?:star|rating)|rating\s*(?:of\s*)?4\+?|four\s*star)\b/i.test(directives);
}

// ─── Dish Infographic Image Mapping ──────────────────────────────────────────

interface DishImageEntry {
  keywords: string[];
  image: string;
  isVeg: boolean;
  category: string;
}

const DISH_IMAGE_LIBRARY: DishImageEntry[] = [
  { keywords: ['biryani', 'biriyani', 'briyani'], image: '/dishes/biryani.png', isVeg: false, category: 'Indian' },
  { keywords: ['butter chicken', 'murgh makhani'], image: '/dishes/butter_chicken.png', isVeg: false, category: 'North Indian' },
  { keywords: ['paneer tikka', 'tikka paneer'], image: '/dishes/paneer_tikka.png', isVeg: true, category: 'North Indian' },
  { keywords: ['butter paneer', 'paneer butter masala', 'paneer makhani', 'shahi paneer'], image: '/dishes/butter_paneer.png', isVeg: true, category: 'North Indian' },
  { keywords: ['masala dosa', 'dosa', 'paper dosa', 'crispy dosa'], image: '/dishes/masala_dosa.png', isVeg: true, category: 'South Indian' },
  { keywords: ['idli', 'idli sambar', 'idly'], image: '/dishes/masala_dosa.png', isVeg: true, category: 'South Indian' },
  { keywords: ['chole bhature', 'chhole bhature', 'chole bature'], image: '/dishes/thali.png', isVeg: true, category: 'North Indian' },
  { keywords: ['pizza', 'margherita', 'farmhouse'], image: '/dishes/pizza.png', isVeg: true, category: 'Italian' },
  { keywords: ['pasta', 'penne', 'spaghetti', 'alfredo', 'arrabiata'], image: '/dishes/pasta.png', isVeg: true, category: 'Italian' },
  { keywords: ['burger', 'zinger', 'whopper'], image: '/dishes/burger.png', isVeg: false, category: 'Fast Food' },
  { keywords: ['noodles', 'hakka noodles', 'chow mein', 'schezwan noodles'], image: '/dishes/noodles.png', isVeg: true, category: 'Asian' },
  { keywords: ['fried rice', 'veg fried rice', 'schezwan rice'], image: '/dishes/fried_rice.png', isVeg: true, category: 'Asian' },
  { keywords: ['momos', 'momo', 'dumpling', 'dim sum'], image: '/dishes/momos.png', isVeg: true, category: 'Asian' },
  { keywords: ['cappuccino', 'latte', 'espresso', 'americano', 'coffee'], image: '/dishes/cappuccino.png', isVeg: true, category: 'Café' },
  { keywords: ['chai', 'tea', 'masala chai', 'cutting chai'], image: '/dishes/chai.png', isVeg: true, category: 'Café' },
  { keywords: ['thali', 'veg thali', 'north indian thali', 'south indian thali', 'meals'], image: '/dishes/thali.png', isVeg: true, category: 'Indian' },
  { keywords: ['garlic bread', 'cheesy garlic bread'], image: '/dishes/garlic_bread.png', isVeg: true, category: 'Italian' },
  { keywords: ['sandwich', 'grilled sandwich', 'club sandwich'], image: '/dishes/garlic_bread.png', isVeg: true, category: 'Fast Food' },
  { keywords: ['cake', 'pastry', 'brownie', 'dessert'], image: '/dishes/cappuccino.png', isVeg: true, category: 'Dessert' },
  { keywords: ['ice cream', 'gelato', 'sundae', 'kulfi'], image: '/dishes/chai.png', isVeg: true, category: 'Dessert' },
  { keywords: ['wrap', 'roll', 'kathi roll', 'frankie'], image: '/dishes/momos.png', isVeg: true, category: 'Fast Food' },
  { keywords: ['pad thai', 'thai'], image: '/dishes/pad_thai.png', isVeg: false, category: 'Asian' },
  { keywords: ['lassi', 'sweet lassi', 'dry fruit lassi'], image: '/dishes/lassi.png', isVeg: true, category: 'Beverage' },
  { keywords: ['chicken', 'mutton', 'botti', 'fish', 'pork', 'beef', 'meat', 'kabab', 'kebab', 'fry', 'non-veg', 'nonveg'], image: '/dishes/butter_chicken.png', isVeg: false, category: 'Non-Veg' },
  { keywords: ['paneer', 'dal', 'sabji', 'curry', 'veg', 'rice', 'roti', 'naan', 'paratha'], image: '/dishes/butter_paneer.png', isVeg: true, category: 'Veg' },
  { keywords: ['puff', 'bun', 'roll', 'sandwich', 'bread', 'toast'], image: '/dishes/garlic_bread.png', isVeg: true, category: 'Bakery' },
  { keywords: ['cake', 'pastry', 'dessert', 'sweet', 'ice cream', 'lassee', 'shake'], image: '/dishes/lassi.png', isVeg: true, category: 'Dessert' },
  { keywords: ['coffee', 'tea', 'chai', 'beverage', 'drink'], image: '/dishes/cappuccino.png', isVeg: true, category: 'Beverage' },
];

const HERO_IMAGES = [
  { image: '/hero/margherita_pizza.png', isVeg: true, dish: 'Margherita Pizza' },
  { image: '/hero/chicken_biryani.png', isVeg: false, dish: 'Chicken Biryani' },
  { image: '/hero/butter_paneer.png', isVeg: true, dish: 'Butter Paneer' },
  { image: '/hero/masala_dosa.png', isVeg: true, dish: 'Masala Dosa' },
  { image: '/hero/cappuccino.png', isVeg: true, dish: 'Cappuccino' },
  { image: '/hero/pad_thai.png', isVeg: false, dish: 'Pad Thai' },
];

/**
 * Find the best matching dish image for a given prompt/item name.
 */
function matchDishImage(prompt: string, specificItem?: string): { imageUrl: string; dishName: string } | null {
  const searchStr = specificItem || prompt;
  const lower = searchStr.toLowerCase();
  let bestMatch: DishImageEntry | null = null;
  let bestKeywordLen = 0;

  for (const entry of DISH_IMAGE_LIBRARY) {
    for (const kw of entry.keywords) {
      if (lower.includes(kw) && kw.length > bestKeywordLen) {
        bestMatch = entry;
        bestKeywordLen = kw.length;
      }
    }
  }

  if (bestMatch) {
    // Capitalize the matched keyword for display
    const displayName = bestMatch.keywords[0].split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    return { imageUrl: bestMatch.image, dishName: displayName };
  }

  // Fallback to LoremFlickr for dynamic real-time image rendering
  const fallbackName = specificItem ? 
    specificItem.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') : 
    'Delicious Food';
  
  const query = encodeURIComponent((specificItem || 'food').replace(/\s+/g, ','));
  return {
    imageUrl: `https://loremflickr.com/1600/900/${query},food,delicious/all`,
    dishName: fallbackName
  };
}

/**
 * Emit dish visual SSE event based on user prompt.
 */
function emitDishVisual(message: string, specificItem?: string) {
  const match = matchDishImage(message, specificItem);
  if (match) {
    broadcast({ type: 'dish_visual', data: match });
  }
}

// ─── Feast Intent Parser ──────────────────────────────────────────────────────

function parseFeastIntent(message: string): FeastOrder[] | null {
  // Detect multi-restaurant patterns: "X from RestA and Y from RestB"
  // Must have at least 2 "from <restaurant>" patterns
  
  // Remove address suffix like "to Bangalore Home" before parsing
  const cleanMsg = message.replace(/\s+to\s+(?:my\s+)?(?:\w+\s+)*(?:home|house|office|work|address)\b.*$/i, '').trim();
  
  // Match segments: "<items> from <restaurant>"
  // Strategy: split by " and " or "," but only when followed by another "from" pattern
  const segments: Array<{ itemsText: string; restaurantText: string }> = [];
  
  // Use a greedy approach: find all "from <restaurant>" boundaries
  const fromPattern = /\s+from\s+/gi;
  const fromMatches: Array<{ index: number; length: number }> = [];
  let m;
  while ((m = fromPattern.exec(cleanMsg)) !== null) {
    fromMatches.push({ index: m.index, length: m[0].length });
  }
  
  if (fromMatches.length < 2) return null; // Not a feast — need 2+ restaurants
  
  // Split the message at each "from" boundary
  // For "2 pizza from Dominos and DBC from Corner House":
  //   segment 0: items="2 pizza", restaurant="Dominos"
  //   segment 1: items="DBC", restaurant="Corner House"
  for (let i = 0; i < fromMatches.length; i++) {
    const fromStart = fromMatches[i].index;
    const afterFrom = fromStart + fromMatches[i].length;
    
    // Items text: from start of message (or after previous restaurant) to this "from"
    let itemsStart = 0;
    if (i > 0) {
      // Find separator (and/,) between previous restaurant and this item
      const prevRestEnd = fromMatches[i - 1].index + fromMatches[i - 1].length;
      const betweenText = cleanMsg.substring(prevRestEnd, fromStart);
      // The restaurant name of the previous segment ends at a separator
      const sepMatch = betweenText.match(/^(.+?)(?:\s*(?:,\s*(?:and\s+)?|\s+and\s+))(.+)$/i);
      if (sepMatch) {
        // Previous restaurant = sepMatch[1], current items = sepMatch[2]
        if (segments.length > 0) {
          segments[segments.length - 1].restaurantText = sepMatch[1].trim();
        }
        itemsStart = prevRestEnd + (betweenText.indexOf(sepMatch[2]));
      } else {
        // No clear separator — everything between prev "from" and this "from" 
        // is the prev restaurant. Items for this segment start here.
        if (segments.length > 0) {
          segments[segments.length - 1].restaurantText = betweenText.trim();
        }
        itemsStart = fromStart; // Will produce empty items
      }
    }
    
    const itemsText = i === 0 
      ? cleanMsg.substring(0, fromStart).replace(/^(?:order|get|want|bring|grab|i\s+want)\s+/i, '').trim()
      : cleanMsg.substring(itemsStart, fromStart).replace(/^(?:order|get|want|bring|grab|and|,)\s*/i, '').trim();
    
    // Restaurant text: from after "from" to the next separator or end
    let restaurantText = '';
    if (i < fromMatches.length - 1) {
      // Will be filled by next iteration
      restaurantText = ''; // placeholder
    } else {
      // Last segment — restaurant goes to end of string
      restaurantText = cleanMsg.substring(afterFrom).trim();
    }
    
    segments.push({ itemsText, restaurantText });
  }
  
  // Fill in the last restaurant (everything after the last "from")
  const lastFrom = fromMatches[fromMatches.length - 1];
  segments[segments.length - 1].restaurantText = cleanMsg.substring(lastFrom.index + lastFrom.length).trim();
  
  // Validate: need at least 2 segments with non-empty restaurant names
  const validSegments = segments.filter(s => s.restaurantText && s.itemsText);
  if (validSegments.length < 2) return null;
  
  // Build FeastOrder stubs
  const feastOrders: FeastOrder[] = validSegments.map(seg => {
    // Parse items from the items text (reuse logic from parseIntent)
    const chunks = seg.itemsText.split(/\s+and\s+|,/).map(s => s.trim()).filter(s => s.length > 0);
    const items: Array<{ name: string; quantity: number }> = [];
    
    for (const chunk of chunks) {
      let name = chunk;
      let qty = 1;
      const qtyMatch = name.match(/^(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(.+)$/i);
      if (qtyMatch) {
        const qStr = qtyMatch[1].toLowerCase();
        const numMap: Record<string, number> = {
          'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5,
          'six': 6, 'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10
        };
        qty = numMap[qStr] || parseInt(qStr, 10);
        name = qtyMatch[2].trim();
      }
      name = name.replace(/[''\".,!?]+$/g, '');
      if (name.endsWith('s') && !name.endsWith('ss')) {
        name = name.replace(/s$/i, '');
      }
      name = name.replace(/[''\".,!?]+$/g, '');
      if (name) items.push({ name, quantity: qty });
    }
    
    return {
      restaurantQuery: seg.restaurantText.replace(/\s*(?:restaurant|hotel|cafe|shop)s?\s*$/i, '').trim(),
      items,
      restaurant: null,
      menuItems: [],
      cartItems: [],
      capturedCart: null,
      eta: 0,
      orderId: null,
      status: 'pending' as const,
      placementDelay: 0,
      appliedCoupon: null,
      couponDiscount: 0,
    };
  });
  
  return feastOrders;
}

// ─── Feast Pipeline: Multi-restaurant orchestration ───────────────────────────

async function runFeastPipeline(message: string, feastOrders: FeastOrder[]) {
  activeSession = freshSession();
  activeSession.feast = {
    enabled: true,
    orders: feastOrders,
    grandTotal: 0,
    alignedEta: 0,
  };
  
  emitStateChange('analyzing');
  emitLog('info', 'agent', `🍽️ FEAST MODE — Ordering from ${feastOrders.length} restaurants`);
  emitDomainEvent('feast_started', {
    orderCount: feastOrders.length,
    restaurants: feastOrders.map(o => o.restaurantQuery),
  });

  // Fetch directives & check veg constraints on prompt
  const directives = await getAgentDirectives();
  try {
    validatePromptForVeg(message, directives);
  } catch (err: any) {
    emitLog('error', 'agent', err.message);
    emitStateChange('error');
    activeSession.state = 'error';
    activeSession.error = err.message;
    emitDomainEvent('pipeline_error', { error: err.message });
    throw err;
  }

  // Parse basic intent for address/budget
  const intent = parseIntent(message)!;
  activeSession.intent = intent;

  // Emit dish visual for infographic
  emitDishVisual(message, (feastOrders && feastOrders.length > 0 && feastOrders[0].items.length > 0) ? feastOrders[0].items[0].name : undefined);

  try {
    // ── Step 1: Resolve Address (shared) ──
    emitStateChange('resolving_address');
    emitLog('info', 'mcp', 'Fetching delivery addresses...');
    const addresses = await mcpClient.getAddresses();
    if (addresses.length === 0) throw new Error('No delivery addresses found.');

    // Address matching (same logic as single pipeline)
    let address: any = null;
    const messageLower = message.toLowerCase();
    const candidates: Array<{ addr: any; label: string; length: number; type: string }> = [];
    for (const addr of addresses) {
      if (addr.annotation) candidates.push({ addr, label: addr.annotation.trim().toLowerCase(), length: addr.annotation.trim().length, type: 'annotation' });
      const contactName = addr.address?.split(',')[0]?.trim();
      if (contactName && contactName.length > 2) candidates.push({ addr, label: contactName.toLowerCase(), length: contactName.length, type: 'contact' });
    }
    candidates.sort((a, b) => b.length - a.length);
    for (const candidate of candidates) {
      const escaped = candidate.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escaped}\\b`, 'i').test(messageLower)) { address = candidate.addr; break; }
    }
    if (!address) {
      const keywords = ['work', 'office', 'home', 'other'];
      for (const kw of keywords) {
        if (new RegExp(`\\b${kw}\\b`, 'i').test(message)) {
          const found = addresses.find((a: any) => new RegExp(`\\b${kw}\\b`, 'i').test(a.annotation || ''));
          if (found) { address = found; break; }
        }
      }
    }
    if (!address) address = addresses.find((a: any) => /home/i.test(a.annotation || '')) || addresses[0];

    activeSession.addressId = address.id;
    activeSession.addressLabel = address.annotation ? `${address.annotation} (${address.address})` : address.address;
    emitLog('info', 'mcp', `Using address: ${activeSession.addressLabel}`);
    emitDomainEvent('address_resolved', { id: address.id, label: activeSession.addressLabel });

    // ── Step 2: Process each restaurant sequentially ──
    for (let i = 0; i < feastOrders.length; i++) {
      const fOrder = feastOrders[i];
      fOrder.status = 'searching';
      const orderLabel = `[${i + 1}/${feastOrders.length}] ${fOrder.restaurantQuery}`;

      emitStateChange('searching_restaurants');
      emitLog('info', 'mcp', `${orderLabel}: Searching...`);

      // 2a. Search restaurant
      const allRestaurants = await mcpClient.searchRestaurants(address.id, fOrder.restaurantQuery);
      const openRestaurants = allRestaurants.filter((r: any) => r.isOpen !== false);

      let candidateRestaurants = openRestaurants;
      if (is4PlusRatingDirectiveActive(directives)) {
        const fourPlus = openRestaurants.filter((r: any) => (r.rating || 0) >= 4.0);
        if (fourPlus.length > 0) {
          candidateRestaurants = fourPlus;
          emitLog('info', 'agent', `${orderLabel}: Filtered for restaurants with 4+ rating (retained ${fourPlus.length} of ${openRestaurants.length}).`);
        } else {
          emitLog('warn', 'agent', `${orderLabel}: "4+ rating" directive is active but no restaurant has rating >= 4.0. Falling back.`);
        }
      }

      if (candidateRestaurants.length === 0) throw new Error(`${orderLabel}: No open restaurants found for "${fOrder.restaurantQuery}".`);

      const targetName = fOrder.restaurantQuery.toLowerCase();
      
      // Step A: Find matches in the UNFILTERED list (openRestaurants)
      let unfilteredExact = openRestaurants.find((r: any) => r.name.toLowerCase().includes(targetName));
      let unfilteredMatches: any[] = [];
      
      if (!unfilteredExact) {
        const searchWords = targetName.replace(/\b(biryani|biriyani|foods|restaurant|hotel|the)\b/g, '').trim().split(/\s+/).filter((w: string) => w.length > 2);
        if (searchWords.length > 0) {
          const uniqueWords = searchWords.filter((w: string) => w.length > 4);
          if (uniqueWords.length > 0) {
            unfilteredMatches = openRestaurants.filter((r: any) => uniqueWords.some((w: string) => r.name.toLowerCase().includes(w)));
          }
          if (unfilteredMatches.length === 0) {
            unfilteredMatches = openRestaurants.filter((r: any) => searchWords.every((w: string) => r.name.toLowerCase().includes(w)));
          }
        }
      } else {
        unfilteredMatches = [unfilteredExact];
      }

      // Step B: Filter unfiltered matches against candidateRestaurants
      const candidateMatches = unfilteredMatches.filter((r: any) => 
        candidateRestaurants.some((c: any) => c.id === r.id)
      );

      let selectedRestaurant = null;
      if (candidateMatches.length > 0) {
        selectedRestaurant = candidateMatches[0];
      } else if (unfilteredMatches.length > 0) {
        // Matches exist in openRestaurants but none passed rating constraint
        if (is4PlusRatingDirectiveActive(directives)) {
          const bestUnfiltered = unfilteredExact || unfilteredMatches.sort((a, b) => (b.rating || 0) - (a.rating || 0))[0];
          const errMsg = `Order blocked: "${bestUnfiltered.name}" has a rating of ${bestUnfiltered.rating}★, which violates your directive to always look for 4+ rating.`;
          emitLog('error', 'agent', errMsg);
          emitStateChange('error');
          throw new Error(errMsg);
        }
      }

      if (!selectedRestaurant) {
        selectedRestaurant = candidateRestaurants[0];
      }
      
      fOrder.restaurant = selectedRestaurant;
      fOrder.eta = selectedRestaurant.deliveryTime || 30;
      emitLog('info', 'agent', `${orderLabel}: Found ${selectedRestaurant.name} (⭐ ${selectedRestaurant.rating}, ${selectedRestaurant.deliveryTime} min)`);

      // 2b. Fetch menu & match items
      emitStateChange('fetching_menu');
      emitLog('info', 'mcp', `${orderLabel}: Fetching menu...`);
      const fullMenu = await mcpClient.getRestaurantMenu(selectedRestaurant.id, address.id);
      const fullMenuStr = typeof fullMenu === 'string' ? fullMenu : JSON.stringify(fullMenu);

      // Validate restaurant menu against vegetarian constraints
      validateRestaurantForVeg(selectedRestaurant.name, fullMenuStr, directives);

      // Reuse parseMenuString from the existing pipeline
      const parseMenuString = (menuStr: string, query: string) => {
        const lines = menuStr.split('\n');
        interface ParsedItem { lineIndex: number; name: string; price: number; id: string; hasVariants: boolean; score: number; }
        const parsedItems: ParsedItem[] = [];
        const normalizeSpellings = (s: string) => s.toLowerCase().replace(/[''\".,!?]/g, '').replace(/biriyani/g, 'biryani').replace(/\b(idlis?|idlys?)\b/g, 'idli');
        const searchTerms = normalizeSpellings(query).split(/\s+/);
        const isIdliQuery = searchTerms.some(t => t.includes('idli'));
        for (let idx = 0; idx < lines.length; idx++) {
          const line = lines[idx];
          const itemMatch = line.match(/^(.+?)\s*[—–]\s*₹([\d,.]+).*?\(ID:\s*([^)]+)\)/);
          if (itemMatch) {
            const rawName = itemMatch[1].replace(/^\s*(?:\d+\.\s*|-\s*|\*\s*|•\s*)/, '').trim();
            const normalizedName = normalizeSpellings(rawName);
            const nextLine = idx + 1 < lines.length ? lines[idx + 1] : '';
            const hasVariants = /Variants?\s*\(/i.test(nextLine);
            let score = searchTerms.filter(t => normalizedName.includes(t)).length;
            if (/\[Regular\]|\[Small\]|\[Default\]|\[Single\]/i.test(rawName)) score += 2;
            if (hasVariants) score -= 0.5;
            if (isIdliQuery && /\bidlis?\b/i.test(rawName)) score += 0.1;
            parsedItems.push({ lineIndex: idx, name: rawName, price: parseFloat(itemMatch[2].replace(',', '')), id: itemMatch[3].trim(), hasVariants, score });
          }
        }
        parsedItems.sort((a, b) => b.score - a.score);
        if (parsedItems.length > 0 && parsedItems[0].score > 0) {
          const best = parsedItems[0];
          let variants: Array<{ group_id: string; variation_id: string }> = [];
          if (best.hasVariants) {
            for (let vi = best.lineIndex + 1; vi < lines.length && vi <= best.lineIndex + 5; vi++) {
              if (/^\d+\./.test(lines[vi])) break;
              const variantMatch = lines[vi].match(/Variants?\s*\([^)]*\):\s*\[(.+)/i);
              if (variantMatch) {
                const firstVariant = variantMatch[1].match(/\(group:\s*(\d+),\s*var:\s*(\d+)\)/);
                if (firstVariant) variants = [{ group_id: firstVariant[1], variation_id: firstVariant[2] }];
                break;
              }
            }
          }
          return { id: best.id, name: best.name.replace(/\s*\[.*?\]\s*$/, '').trim(), price: best.price, variants, score: best.score };
        }
        return null;
      };

      for (const item of fOrder.items) {
        emitLog('info', 'mcp', `${orderLabel}: Matching "${item.name}"...`);
        const parsed = parseMenuString(fullMenuStr, item.name);
        if (parsed) {
          fOrder.menuItems.push({ id: parsed.id, name: parsed.name, price: parsed.price, quantity: item.quantity, variants: parsed.variants });
          emitLog('info', 'mcp', `${orderLabel}: Found "${parsed.name}" (₹${parsed.price}) x${item.quantity}`);
        } else {
          throw new Error(`${orderLabel}: Could not find "${item.name}" on the menu.`);
        }
      }

      // 2c. Capture cart data: flush → add items → getFoodCart → save locally
      emitStateChange('building_cart');
      emitLog('info', 'mcp', `${orderLabel}: Building cart...`);
      try { await mcpClient.flushFoodCart(); } catch (_) {}

      fOrder.cartItems = fOrder.menuItems.map(item => {
        const cartItem: any = { menu_item_id: item.id, quantity: item.quantity };
        if (item.variants.length > 0) cartItem.variants = item.variants;
        return cartItem;
      });

      await mcpClient.updateFoodCart(selectedRestaurant.id, fOrder.cartItems, address.id, selectedRestaurant.name);

      // Try coupons for this restaurant
      try {
        const couponsResult = await mcpClient.fetchFoodCoupons(selectedRestaurant.id, address.id);
        const couponsStr = typeof couponsResult === 'string' ? couponsResult : (JSON.stringify(couponsResult) || '');
        emitLog('info', 'mcp', `${orderLabel}: Fetching coupons...`);

        // Parse coupons using same robust logic as single-restaurant pipeline
        let bestCouponCode: string | null = null;
        if (couponsStr) {
          const cLines = couponsStr.split('\n');
          for (const cLine of cLines) {
            // Format 1: "  - FLAT125 [✅ APPLICABLE] — Save ₹125 on this order!"
            const mcpMatch = cLine.match(/[-•]\s*(\S+)\s*\[([^\]]*)\]\s*[—–-]\s*(.+)/);
            if (mcpMatch) {
              const statusBadge = mcpMatch[2].trim();
              if (statusBadge.includes('APPLICABLE') && !statusBadge.includes('NOT')) {
                bestCouponCode = mcpMatch[1].trim();
                break;
              }
              continue;
            }
            // Format 2: "1. TRYNEW — Get ₹125 off | Min order ₹199"
            const numberedMatch = cLine.match(/^\d+\.\s*(\S+)\s*[—–-]\s*(.+)/);
            if (numberedMatch) {
              const notApplicable = cLine.toLowerCase().includes('not applicable') || cLine.toLowerCase().includes('not valid');
              if (!notApplicable) {
                bestCouponCode = numberedMatch[1].trim();
                break;
              }
            }
          }
        }

        if (bestCouponCode) {
          try {
            const applyResult = await mcpClient.applyFoodCoupon(bestCouponCode, address.id);
            fOrder.appliedCoupon = bestCouponCode;
            emitLog('info', 'agent', `${orderLabel}: Applied coupon ${bestCouponCode}`);

            // Extract discount from apply result
            const applyStr = typeof applyResult === 'string' ? applyResult : JSON.stringify(applyResult);
            const savedMatch = applyStr.match(/Discount:\s*-?₹?([\d,.]+)/i) || applyStr.match(/sav(?:e|ing|ed)\s*₹?\s*([\d,.]+)/i) || applyStr.match(/₹\s*([\d,.]+)\s*(?:off|discount)/i);
            if (savedMatch) {
              fOrder.couponDiscount = parseFloat(savedMatch[1].replace(',', ''));
              emitLog('info', 'agent', `${orderLabel}: Coupon ${bestCouponCode} saves ₹${fOrder.couponDiscount}`);
            }
          } catch (applyErr: any) {
            emitLog('warn', 'mcp', `${orderLabel}: Could not apply coupon ${bestCouponCode}: ${applyErr.message}`);
          }
        } else {
          emitLog('info', 'agent', `${orderLabel}: No applicable coupons found.`);
        }
      } catch (_) {
        emitLog('info', 'agent', `${orderLabel}: Coupon fetch skipped.`);
      }

      // Get final cart with accurate totals
      const cartResult = await mcpClient.getFoodCart(address.id, selectedRestaurant.name);
      const cartStr = typeof cartResult === 'string' ? cartResult : JSON.stringify(cartResult);

      // Parse cart totals
      let toPay = fOrder.menuItems.reduce((s, i) => s + i.price * i.quantity, 0);
      let itemTotal = toPay;
      let deliveryFee = 0;
      let taxes = 0;
      let paymentMethod = 'Cash on Delivery';

      // Try the dedicated get_payment_options tool first.
      // Feast places multiple orders back-to-back without per-order user interaction,
      // so prefer Cash over UPI intent flows that require the user's UPI app.
      try {
        const paymentResult = await mcpClient.getPaymentOptions(address.id);
        const options = parsePaymentOptions(paymentResult);
        const cashOption = options.find(o => o.type === 'Cash');
        if (cashOption) {
          paymentMethod = cashOption.name;
        } else if (options.length > 0) {
          paymentMethod = options[0].name;
        }
      } catch {
        // Fallback to cart text parsing
        const paymentMatch = cartStr.match(/payment\s*methods?\s*:\s*(.+?)(?:\n|$|Cart widget)/i);
        if (paymentMatch) paymentMethod = paymentMatch[1].trim();
      }

      const toPayMatch = cartStr.match(/(?:to pay|grand total|order total)[:\s]*₹?\s*([\d,.]+)/i);
      if (toPayMatch) toPay = parseFloat(toPayMatch[1].replace(',', ''));

      const itemTotalMatch = cartStr.match(/item total[:\s]*₹?\s*([\d,.]+)/i);
      if (itemTotalMatch) itemTotal = parseFloat(itemTotalMatch[1].replace(',', ''));

      const deliveryMatch = cartStr.match(/delivery[:\s]*(?:₹\s*([\d,.]+)|FREE)/i);
      if (deliveryMatch) deliveryFee = deliveryMatch[1] ? parseFloat(deliveryMatch[1].replace(',', '')) : 0;

      const taxMatch = cartStr.match(/tax(?:es)?\s*(?:&\s*charges?)?[:\s]*₹?\s*([\d,.]+)/i);
      if (taxMatch) taxes = parseFloat(taxMatch[1].replace(',', ''));

      // Coupon discount — matches both "discount: -₹29" and "Coupon (CODE): -₹29"
      const discountMatch = cartStr.match(/(?:discount|coupon\s*\([^)]*\))[:\s]*-?₹?\s*([\d,.]+)/i);
      if (discountMatch) fOrder.couponDiscount = parseFloat(discountMatch[1].replace(',', ''));

      fOrder.capturedCart = {
        items: fOrder.menuItems.map(mi => ({ name: mi.name, price: mi.price, quantity: mi.quantity })),
        itemTotal,
        deliveryFee,
        taxes,
        toPay,
        paymentMethod,
      };
      fOrder.status = 'cart_captured';

      emitLog('info', 'agent', `${orderLabel}: ✓ Cart captured — ₹${toPay} (${fOrder.menuItems.map(mi => `${mi.quantity}x ${mi.name}`).join(', ')})`);
      emitDomainEvent('feast_restaurant_progress', {
        index: i,
        total: feastOrders.length,
        restaurant: selectedRestaurant.name,
        restaurantId: selectedRestaurant.id,
        items: fOrder.capturedCart.items,
        eta: fOrder.eta,
        subtotal: toPay,
        deliveryTime: selectedRestaurant.deliveryTime,
      });
    }

    // ── Step 3: Calculate ETA alignment ──
    const maxEta = Math.max(...feastOrders.map(o => o.eta));
    activeSession.feast!.alignedEta = maxEta;
    for (const fOrder of feastOrders) {
      fOrder.placementDelay = Math.max(0, maxEta - fOrder.eta);
      fOrder.status = 'queued';
    }

    // Grand total
    const grandTotal = feastOrders.reduce((sum, o) => sum + (o.capturedCart?.toPay || 0), 0);
    activeSession.feast!.grandTotal = grandTotal;

    emitLog('info', 'agent', `🍽️ FEAST SUMMARY: ${feastOrders.length} restaurants, Grand Total ₹${grandTotal}, All arriving in ~${maxEta} min`);

    // ── Step 4: Request combined AP2 ──
    emitStateChange('requesting_ap2');
    emitLog('info', 'ap2', 'Dispatching Feast Payment Authorization...');

    emitDomainEvent('feast_ap2_required', {
      orders: feastOrders.map((o, i) => ({
        index: i,
        restaurant: o.restaurant?.name || o.restaurantQuery,
        restaurantId: o.restaurant?.id,
        items: o.capturedCart?.items || [],
        eta: o.eta,
        subtotal: o.capturedCart?.toPay || 0,
        itemTotal: o.capturedCart?.itemTotal || 0,
        deliveryFee: o.capturedCart?.deliveryFee || 0,
        taxes: o.capturedCart?.taxes || 0,
        coupon: o.appliedCoupon,
        couponDiscount: o.couponDiscount,
        delay: o.placementDelay,
        paymentMethod: o.capturedCart?.paymentMethod || 'Cash on Delivery',
      })),
      grandTotal,
      alignedEta: maxEta,
    });

    // Pipeline pauses here — waiting for AP2

  } catch (err: any) {
    activeSession.state = 'error';
    activeSession.error = err.message;
    emitStateChange('error');
    emitLog('error', 'agent', `Feast pipeline failed: ${err.message}`);
    emitDomainEvent('pipeline_error', { error: err.message });
  }
}

// ─── Feast: Post-AP2 Execution ────────────────────────────────────────────────

async function executeFeastAfterAP2() {
  const feast = activeSession.feast!;
  const isRealOrder = getEnableRealOrder();
  const addressId = activeSession.addressId!;

  // Target delivery time delay
  const targetTime = activeSession.intent?.targetDeliveryTimeMin;
  const maxEta = feast.alignedEta || Math.max(...feast.orders.map(o => o.eta));

  // Create abort controller for the entire feast execution
  scheduledOrderAbort = new AbortController();
  const signal = scheduledOrderAbort.signal;

  try {
    if (isRealOrder && targetTime && targetTime > maxEta) {
      const initialWaitMin = targetTime - maxEta;
      const waitTimeMs = initialWaitMin * 60 * 1000;
      
      emitStateChange('scheduling_order');
      emitLog('info', 'agent', `⏳ Feast Scheduled: Waiting ${initialWaitMin} min before starting placements (Target delivery in ${targetTime} min, Max ETA is ${maxEta} min).`);
      emitDomainEvent('order_scheduled', {
        waitTimeMs,
        targetTime,
        eta: maxEta,
        waitTimeMin: initialWaitMin,
      });
      
      await cancellableSleep(waitTimeMs, signal);
    } else if (!isRealOrder && targetTime && targetTime > maxEta) {
      emitLog('info', 'agent', `⏰ Scheduling not available in cart-only mode. Items are already in Swiggy carts — open the app to checkout when you're ready.`);
    }

    emitStateChange('placing_order');

    if (!isRealOrder) {
      // ── Cart-only mode: show combined cart summary ──
      emitLog('info', 'agent', '🛒 FEAST CART-ONLY MODE — showing combined cart summary.');

      // Restore the first restaurant's cart in Swiggy for convenience
      const firstOrder = feast.orders[0];
      if (firstOrder?.restaurant && firstOrder.cartItems.length > 0) {
        try {
          await mcpClient.flushFoodCart();
          await mcpClient.updateFoodCart(firstOrder.restaurant.id, firstOrder.cartItems, addressId, firstOrder.restaurant.name);
          emitLog('info', 'agent', `Restored ${firstOrder.restaurant.name}'s cart in Swiggy app.`);
        } catch (_) {}
      }

      const feastCartReadyData = {
        orders: feast.orders.map(o => ({
          restaurant: o.restaurant?.name || o.restaurantQuery,
          restaurantId: o.restaurant?.id || '',
          deliveryTime: o.eta,
          items: o.capturedCart?.items || [],
          itemTotal: o.capturedCart?.itemTotal || 0,
          deliveryFee: o.capturedCart?.deliveryFee || 0,
          taxes: o.capturedCart?.taxes || 0,
          toPay: o.capturedCart?.toPay || 0,
          coupon: o.appliedCoupon,
          couponDiscount: o.couponDiscount,
        })),
        grandTotal: feast.grandTotal,
      };
      emitDomainEvent('feast_cart_ready', feastCartReadyData);

      scheduledOrderAbort = null;
      emitStateChange('completed');
      return;
    }

    // ── Real order mode: staggered autonomous placement ──
    emitLog('info', 'agent', `🍽️ FEAST: Placing ${feast.orders.length} orders with ETA-aligned scheduling...`);

    // Sort by placementDelay ascending (0 delay = place first = longest ETA restaurant)
    const sortedOrders = [...feast.orders].sort((a, b) => a.placementDelay - b.placementDelay);

    for (const fOrder of sortedOrders) {
      const orderLabel = fOrder.restaurant?.name || fOrder.restaurantQuery;

      // Check if cancelled before processing this restaurant
      if (signal.aborted) throw new OrderCancelledError();

      // Wait if needed for ETA alignment
      if (fOrder.placementDelay > 0) {
        fOrder.status = 'queued';
        emitLog('info', 'agent', `⏳ ${orderLabel}: Waiting ${fOrder.placementDelay} min for ETA alignment...`);
        emitDomainEvent('feast_order_queued', {
          restaurant: orderLabel,
          delay: fOrder.placementDelay,
        });
        await cancellableSleep(fOrder.placementDelay * 60 * 1000, signal);
      }

      // Check again before placing order
      if (signal.aborted) throw new OrderCancelledError();

      // Place this order
      fOrder.status = 'placing';
      emitLog('info', 'mcp', `🚀 ${orderLabel}: Placing order...`);
      emitDomainEvent('feast_order_placing', { restaurant: orderLabel });

      try {
        await mcpClient.flushFoodCart();
        await mcpClient.updateFoodCart(fOrder.restaurant!.id, fOrder.cartItems, addressId, fOrder.restaurant!.name);

        // Re-apply coupon if one was found
        if (fOrder.appliedCoupon) {
          try { await mcpClient.applyFoodCoupon(fOrder.appliedCoupon, addressId); } catch (_) {}
        }

        // Final check before the irreversible place_food_order call
        if (signal.aborted) throw new OrderCancelledError();

        const orderResult = await mcpClient.placeFoodOrder(addressId, fOrder.capturedCart?.paymentMethod);
        const resultStr = typeof orderResult === 'string' ? orderResult : JSON.stringify(orderResult);

        // Check if the order actually failed
        const lowerResult = resultStr.toLowerCase();
        if (lowerResult.includes('failed') || lowerResult.includes('error') || lowerResult.includes('could not') ||
            lowerResult.includes('unable') || lowerResult.includes('not placed') || lowerResult.includes('unsuccessful') ||
            lowerResult.includes('rejected') || lowerResult.includes('denied') || lowerResult.includes('payment failed') ||
            lowerResult.includes('not successful') || lowerResult.includes('try again') || lowerResult.includes('unsupported') ||
            lowerResult.includes('invalid') || lowerResult.includes('not available') || lowerResult.includes('something went wrong') ||
            lowerResult.includes('please use')) {
          throw new Error(`Swiggy order failed: ${resultStr.substring(0, 500)}`);
        }

        const orderIdMatch = resultStr.match(/order\s*(?:id|#|number)[:\s]*([A-Za-z0-9-]+)/i);
        fOrder.orderId = orderIdMatch ? orderIdMatch[1] : `FEAST-${Date.now()}`;
        fOrder.status = 'placed';

        emitLog('info', 'agent', `✅ ${orderLabel}: Order placed! ID: ${fOrder.orderId}`);
        emitDomainEvent('feast_order_placed', {
          restaurant: orderLabel,
          orderId: fOrder.orderId,
          status: 'placed',
        });

        // Save to DB (initial — pre-reconciliation)
        try {
          await db.run(
            `INSERT INTO orders (order_id, restaurant, restaurant_id, item, amount, delivery_fee, taxes, total, delivery_time, coupon_code, coupon_discount, payment_method, status, eta, source, timestamp)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            fOrder.orderId,
            fOrder.restaurant?.name || '',
            fOrder.restaurant?.id || '',
            fOrder.menuItems.map(mi => `${mi.quantity}x ${mi.name}`).join(', '),
            fOrder.capturedCart?.itemTotal || 0,
            fOrder.capturedCart?.deliveryFee || 0,
            fOrder.capturedCart?.taxes || 0,
            fOrder.capturedCart?.toPay || 0,
            fOrder.eta,
            fOrder.appliedCoupon || null,
            fOrder.couponDiscount || 0,
            fOrder.capturedCart?.paymentMethod || 'COD',
            'Placed',
            fOrder.eta,
            'mcp',
            new Date().toISOString()
          );
        } catch (_) {}

        // Reconcile: fetch actual order details from Swiggy for real amounts
        try {
          const details = await mcpClient.getFoodOrderDetails(fOrder.orderId!);
          const detailsStr = typeof details === 'string' ? details : JSON.stringify(details);
          const actualTotalMatch = detailsStr.match(/(?:total|amount|to pay|grand total)[:\s]*₹?\s*([\d,.]+)/i);
          if (actualTotalMatch) {
            const actualTotal = parseFloat(actualTotalMatch[1].replace(',', ''));
            if (actualTotal > 0 && actualTotal !== (fOrder.capturedCart?.toPay || 0)) {
              await db.run(
                `UPDATE orders SET total = ?, status = 'Confirmed' WHERE order_id = ?`,
                actualTotal,
                fOrder.orderId
              );
              emitLog('info', 'agent', `${orderLabel}: Reconciled — Actual total ₹${actualTotal} (cart showed ₹${fOrder.capturedCart?.toPay || 0})`);
            }
          }
        } catch (reconErr: any) {
          emitLog('warn', 'agent', `${orderLabel}: Reconciliation skipped — ${reconErr.message}`);
        }

      } catch (err: any) {
        // Re-throw cancellation errors so the outer catch handles them
        if (err instanceof OrderCancelledError) throw err;

        fOrder.status = 'failed';
        emitLog('error', 'agent', `❌ ${orderLabel}: Failed — ${err.message}`);
        emitDomainEvent('feast_order_placed', {
          restaurant: orderLabel,
          orderId: null,
          status: 'failed',
          error: err.message,
        });
      }
    }

    // Feast complete
    scheduledOrderAbort = null;
    emitLog('info', 'agent', `🍽️ FEAST COMPLETE! ${feast.orders.filter(o => o.status === 'placed').length}/${feast.orders.length} orders placed.`);
    emitDomainEvent('feast_complete', {
      orders: feast.orders.map(o => ({
        restaurant: o.restaurant?.name || o.restaurantQuery,
        orderId: o.orderId,
        status: o.status,
        toPay: o.capturedCart?.toPay || 0,
      })),
      grandTotal: feast.grandTotal,
    });

    emitStateChange('completed');

  } catch (err: any) {
    if (err instanceof OrderCancelledError) {
      // ── Cancellation by user ──
      scheduledOrderAbort = null;
      const placedCount = feast.orders.filter(o => o.status === 'placed').length;
      if (placedCount > 0) {
        emitLog('info', 'agent', `🚫 Feast CANCELLED by user. ${placedCount} order(s) were already placed on Swiggy (cannot be cancelled via MCP). Remaining orders aborted.`);
      } else {
        emitLog('info', 'agent', '🚫 Feast CANCELLED by user. No orders were placed.');
      }
      emitDomainEvent('order_cancelled', {
        reason: 'User cancelled scheduled feast order.',
        ordersPlaced: placedCount,
        ordersAborted: feast.orders.filter(o => o.status !== 'placed').length,
      });
      activeSession.state = 'idle';
      emitStateChange('idle');
      emitLegacySession();

      // Flush the Swiggy cart
      if (mcpClient.useMCP && mcpClient.connected) {
        try { await mcpClient.flushFoodCart(); } catch (_) {}
      }
      return;
    }

    // Non-cancellation error
    activeSession.state = 'error';
    activeSession.error = err.message;
    emitStateChange('error');
    emitLog('error', 'agent', `Feast execution failed: ${err.message}`);
    emitDomainEvent('pipeline_error', { error: err.message });
    emitLegacySession();
  }
}

function parseCartDescription(cartStr: string): Cart {
  const items: Array<{ itemId: string; name: string; price: number; quantity: number }> = [];
  const lines = cartStr.split('\n');
  for (const line of lines) {
    const itemMatch = line.match(/^\s*[-•]\s*(.+?)\s*—\s*₹\s*([\d,.]+)\s*(?:\(ID:\s*([^)]+)\))?(?:\s*x\s*(\d+))?/i);
    if (itemMatch) {
      const name = itemMatch[1].trim();
      const unitPrice = parseFloat(itemMatch[2].replace(',', ''));
      const id = itemMatch[3] ? itemMatch[3].trim() : '';
      const quantity = itemMatch[4] ? parseInt(itemMatch[4], 10) : 1;
      items.push({
        itemId: id,
        name,
        price: unitPrice,
        quantity,
      });
    }
  }

  let subtotal = 0;
  let deliveryFee = 0;
  let taxes = 0;
  let total = 0;

  const subtotalMatch = cartStr.match(/item total[:\s]*₹?\s*([\d,.]+)/i);
  if (subtotalMatch) subtotal = parseFloat(subtotalMatch[1].replace(',', ''));

  const deliveryMatch = cartStr.match(/delivery(?: fee)?[:\s]*₹?\s*([\d,.]+)/i);
  if (deliveryMatch) deliveryFee = parseFloat(deliveryMatch[1].replace(',', ''));

  const taxesMatch = cartStr.match(/(?:taxes & charges|taxes|charges)[:\s]*₹?\s*([\d,.]+)/i);
  if (taxesMatch) taxes = parseFloat(taxesMatch[1].replace(',', ''));

  const totalMatch = cartStr.match(/(?:to pay|grand total|order total|(?<![Ii]tem\s)\btotal\b)[:\s]*₹?\s*([\d,.]+)/i);
  if (totalMatch) total = parseFloat(totalMatch[1].replace(',', ''));

  return {
    items,
    subtotal,
    deliveryFee,
    taxes,
    total,
  };
}

// ─── Pipeline: MCP-based ordering flow ────────────────────────────────────────

async function runMCPPipeline(message: string) {
  activeSession = freshSession();
  emitStateChange('analyzing');
  emitLog('info', 'agent', `Processing request: "${message}"`);

  // Fetch directives & check veg constraints on prompt
  const directives = await getAgentDirectives();
  try {
    validatePromptForVeg(message, directives);
  } catch (err: any) {
    emitLog('error', 'agent', err.message);
    emitStateChange('error');
    activeSession.state = 'error';
    activeSession.error = err.message;
    emitDomainEvent('pipeline_error', { error: err.message });
    throw err;
  }

  // 1. Parse Intent
  const intent = parseIntent(message)!;
  activeSession.intent = intent;

  // Emit dish visual for infographic
  // Note: no placeholder dish visual here — the real item image is emitted
  // from the cart response (update_food_cart structuredContent) once the item
  // is added to the cart.
  emitLog('info', 'agent', `Intent: ${intent.specificItem || 'any item'}${intent.specificRestaurant ? ` from ${intent.specificRestaurant}` : ''}, budget ₹${intent.budget}, ${intent.vegetarianOnly ? 'veg only' : 'any cuisine'}`);
  emitDomainEvent('intent_parsed', intent);

  try {
    // 2. Resolve Address
    emitStateChange('resolving_address');
    emitLog('info', 'mcp', 'Fetching delivery addresses...');

    const addresses = await mcpClient.getAddresses();
    if (addresses.length === 0) {
      throw new Error('No delivery addresses found on your Swiggy account. Please add an address first.');
    }

    // Pick the best matching address based on the prompt.
    // Strategy: search the user's prompt for actual annotation labels and contact names
    // from the fetched addresses. Try longest labels first so "Bangalore Home" is matched
    // before "Home" — this prevents short labels from shadowing longer, more specific ones.
    let address = null;

    const messageLower = message.toLowerCase();

    // Build candidates: each address contributes its annotation and contact name as matchable labels
    const candidates: Array<{ addr: typeof addresses[0]; label: string; length: number; type: string }> = [];
    for (const addr of addresses) {
      if (addr.annotation) {
        candidates.push({ addr, label: addr.annotation.trim().toLowerCase(), length: addr.annotation.trim().length, type: 'annotation' });
      }
      // Extract contact name (first part before comma in address text, e.g. "Vernon Hawes" from "Vernon Hawes, Villa 224-B...")
      const contactName = addr.address?.split(',')[0]?.trim();
      if (contactName && contactName.length > 2) {
        candidates.push({ addr, label: contactName.toLowerCase(), length: contactName.length, type: 'contact' });
      }
    }

    // Sort by label length descending — longest labels are checked first
    candidates.sort((a, b) => b.length - a.length);

    emitLog('info', 'mcp', `Address candidates (${candidates.length}): ${candidates.map(c => `"${c.label}" [${c.type}]`).join(', ')}`);

    for (const candidate of candidates) {
      // Check if this label appears in the prompt as a whole word/phrase
      const escaped = candidate.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b${escaped}\\b`, 'i');
      if (regex.test(messageLower)) {
        address = candidate.addr;
        emitLog('info', 'mcp', `Matched address by ${candidate.type} "${candidate.label}" found in prompt → ${address.annotation} (ID: ${address.id})`);
        break;
      }
    }

    // Fallback: if no annotation/contact name matched, try common keywords
    if (!address) {
      const keywords = ['work', 'office', 'home', 'other'];
      for (const kw of keywords) {
        const kwRegex = new RegExp(`\\b${kw}\\b`, 'i');
        if (kwRegex.test(message)) {
          const found = addresses.find(a => 
            new RegExp(`\\b${kw}\\b`, 'i').test(a.annotation || '')
          );
          if (found) {
            address = found;
            emitLog('info', 'mcp', `Matched address using keyword "${kw}" in prompt`);
            break;
          }
        }
      }
    }

    // Final fallback: Pick the first address or the first one with "home" in annotation
    if (!address) {
      address = addresses.find(a =>
        /home/i.test(a.annotation || '')
      ) || addresses[0];
      emitLog('info', 'mcp', `No specific address matched in prompt. Defaulting to: ${address.annotation || address.address}`);
    }

    activeSession.addressId = address.id;
    activeSession.addressLabel = address.annotation 
      ? `${address.annotation} (${address.address})` 
      : address.address;
    emitLog('info', 'mcp', `Using address: ${activeSession.addressLabel}`);
    emitDomainEvent('address_resolved', { id: address.id, label: activeSession.addressLabel });

    // 3. Search Restaurants
    emitStateChange('searching_restaurants');
    emitLog('info', 'mcp', `Searching for "${intent.query}" restaurants...`);

    const allRestaurants = await mcpClient.searchRestaurants(address.id, intent.query);

    // Filter for OPEN restaurants only
    const openRestaurants = allRestaurants.filter(r => r.isOpen !== false);

    // Apply 4+ rating constraint if active
    let candidateRestaurants = openRestaurants;
    if (is4PlusRatingDirectiveActive(directives)) {
      const fourPlus = openRestaurants.filter(r => (r.rating || 0) >= 4.0);
      if (fourPlus.length > 0) {
        candidateRestaurants = fourPlus;
        emitLog('info', 'agent', `Applied directive constraint: Filtering for restaurants with 4+ rating (retained ${fourPlus.length} of ${openRestaurants.length} restaurants).`);
      } else {
        emitLog('warn', 'agent', `Directive "Always look for 4+ rating" is active, but no restaurants near your address have a rating of 4.0 or above. Falling back to all open restaurants.`);
      }
    }
    activeSession.restaurants = candidateRestaurants;

    if (candidateRestaurants.length === 0) {
      throw new Error(`No open restaurants found for "${intent.query}". Try a different search.`);
    }

    emitLog('info', 'mcp', `Found ${candidateRestaurants.length} open restaurant(s).`);

    // Pick the best restaurant — prefer exact name match, then highest rating
    let selectedRestaurant = candidateRestaurants[0];
    
    if (intent.specificRestaurant) {
      const targetName = intent.specificRestaurant.toLowerCase();
      
      // Step A: Find matches in the UNFILTERED list (openRestaurants)
      let unfilteredExact = openRestaurants.find(r => r.name.toLowerCase().includes(targetName));
      let unfilteredMatches: any[] = [];
      
      if (!unfilteredExact) {
        const searchWords = targetName
          .replace(/\b(biryani|biriyani|briyani|foods|restaurant|hotel|the)\b/g, '')
          .trim().split(/\s+/).filter(w => w.length > 2);
          
        if (searchWords.length > 0) {
          const uniqueWords = searchWords.filter(w => w.length > 4);
          if (uniqueWords.length > 0) {
            unfilteredMatches = openRestaurants.filter(r => {
              const name = r.name.toLowerCase();
              return uniqueWords.some(w => name.includes(w));
            });
          }
          if (unfilteredMatches.length === 0) {
            unfilteredMatches = openRestaurants.filter(r => {
              const name = r.name.toLowerCase();
              return searchWords.every(w => name.includes(w));
            });
          }
        }
      } else {
        unfilteredMatches = [unfilteredExact];
      }

      // Step B: Filter unfiltered matches against candidateRestaurants
      const candidateMatches = unfilteredMatches.filter(r => 
        candidateRestaurants.some(c => c.id === r.id)
      );

      let exact = null;
      if (candidateMatches.length > 0) {
        // If there are multiple matches in candidate list, ask user or resolve
        if (candidateMatches.length === 1) {
          exact = candidateMatches[0];
        } else {
          emitStateChange('resolving_restaurant');
          emitLog('info', 'agent', `Found ${candidateMatches.length} matches for "${intent.specificRestaurant}". Waiting for user selection...`);
          emitDomainEvent('multiple_restaurants_found', { restaurants: candidateMatches });
          
          exact = await new Promise<any>((resolve) => {
            restaurantResolve = (r: any) => resolve(r);
            setTimeout(() => {
              if (restaurantResolve) {
                emitLog('warn', 'agent', 'Restaurant selection timed out. Picking highest rated match.');
                restaurantResolve = null;
                candidateMatches.sort((a, b) => (b.rating || 0) - (a.rating || 0));
                resolve(candidateMatches[0]);
              }
            }, 60000);
          });
          emitStateChange('searching_restaurants'); // Return to active state
        }
      } else if (unfilteredMatches.length > 0) {
        // Matches exist in openRestaurants but none passed rating constraint
        if (is4PlusRatingDirectiveActive(directives)) {
          const bestUnfiltered = unfilteredExact || unfilteredMatches.sort((a, b) => (b.rating || 0) - (a.rating || 0))[0];
          const errMsg = `Order blocked: "${bestUnfiltered.name}" has a rating of ${bestUnfiltered.rating}★, which violates your directive to always look for 4+ rating.`;
          emitLog('error', 'agent', errMsg);
          emitStateChange('error');
          throw new Error(errMsg);
        }
      }

      if (exact) {
        selectedRestaurant = exact;
      } else {
        const topNames = candidateRestaurants.slice(0, 3).map(r => r.name).join(', ');
        throw new Error(`Could not find "${intent.specificRestaurant}" in the search results for your address. It might be closed or unserviceable right now. Swiggy suggested: ${topNames}.`);
      }
    } else {
      // No specific restaurant requested: sort purely by rating descending
      candidateRestaurants.sort((a, b) => (b.rating || 0) - (a.rating || 0));
      
      // If there are restaurants with rating > 4.0, prefer those over ads with lower ratings
      const topRated = candidateRestaurants.filter(r => (r.rating || 0) >= 4.0);
      if (topRated.length > 0) {
        selectedRestaurant = topRated[0];
      } else {
        selectedRestaurant = candidateRestaurants[0];
      }
    }

    activeSession.selectedRestaurant = selectedRestaurant;
    emitLog('info', 'agent', `Selected: ${selectedRestaurant.name} (⭐ ${selectedRestaurant.rating}, ${selectedRestaurant.deliveryTime} min)`);
    emitDomainEvent('restaurant_found', {
      id: selectedRestaurant.id,
      name: selectedRestaurant.name,
      rating: selectedRestaurant.rating,
      deliveryTime: selectedRestaurant.deliveryTime,
      cuisines: selectedRestaurant.cuisines,
      cloudinaryImageId: selectedRestaurant.cloudinaryImageId,
    });

    // 4. Search for the specific item(s) using full menu
    emitStateChange('fetching_menu');
    const itemsToSearch = intent.items && intent.items.length > 0 
      ? intent.items 
      : [{ name: intent.specificItem || intent.query, quantity: intent.quantity || 1 }];

    const itemNames = itemsToSearch.map(i => i.name).join(', ');
    emitLog('info', 'mcp', `Searching menu for "${itemNames}"${intent.specificRestaurant ? ` at ${selectedRestaurant.name}` : ''}...`);

    // Fetch full menu once for all items (handling paginated MCP responses)
    emitLog('info', 'mcp', `Fetching full menu for ${selectedRestaurant.name}...`);
    let fullMenuStr = '';
    let currentPage = 1;
    while (currentPage <= 15) { // Safety cap to avoid infinite loops
      const pageMenu = await mcpClient.getRestaurantMenu(selectedRestaurant.id, address.id, currentPage);
      const pageStr = typeof pageMenu === 'string' ? pageMenu : JSON.stringify(pageMenu);
      fullMenuStr += pageStr + '\n';
      
      const nextPageMatch = pageStr.match(/Use page=(\d+) for more/i);
      if (nextPageMatch) {
        currentPage = parseInt(nextPageMatch[1], 10);
      } else {
        break;
      }
    }

    // Validate restaurant menu against vegetarian constraints
    validateRestaurantForVeg(selectedRestaurant.name, fullMenuStr, directives);

    const parseMenuString = (menuStr: string, query: string) => {
      const lines = menuStr.split('\n');
      interface ParsedItem { lineIndex: number; name: string; price: number; id: string; hasVariants: boolean; score: number; }
      const parsedItems: ParsedItem[] = [];
      
      const normalizeSpellings = (s: string) => s.toLowerCase()
        .replace(/[''".,!?]/g, '')  // strip stray punctuation before matching
        .replace(/biriyani/g, 'biryani')
        .replace(/\b(idlis?|idlys?)\b/g, 'idli');
      const searchTerms = normalizeSpellings(query).split(/\s+/)
        .map(t => t.trim())
        .filter(t => t.length > 0 && !['in', 'to', 'for', 'with', 'and', 'or', 'of', 'from', 'a', 'an', 'the', 'my', 'your', 'minutes', 'mins', 'min', 'hour', 'hours', 'hrs', 'hr'].includes(t));
      const isIdliQuery = searchTerms.some(t => t.includes('idli'));
      
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const itemMatch = line.match(/^(.+?)\s*[—–]\s*₹([\d,.]+).*?\(ID:\s*([^)]+)\)/);
        if (itemMatch) {
          const rawName = itemMatch[1].replace(/^\s*(?:\d+\.\s*|-\s*|\*\s*|•\s*)/, '').trim();
          const normalizedName = normalizeSpellings(rawName);
          const nextLine = i + 1 < lines.length ? lines[i + 1] : '';
          const hasVariants = /Variants?\s*\(/i.test(nextLine);
          
          let score = 0;
          for (const t of searchTerms) {
            const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regex = new RegExp(`\\b${escaped}`, 'i');
            if (regex.test(normalizedName)) {
              score += 1;
            }
          }

          if (/\[Regular\]|\[Small\]|\[Default\]|\[Single\]/i.test(rawName)) score += 2;
          if (hasVariants) score -= 0.5;
          
          // Prioritize 'idli' or 'idlis' over 'idly' if it's an idli-related query
          if (isIdliQuery && /\bidlis?\b/i.test(rawName)) {
            score += 0.1;
          }
          
          parsedItems.push({ lineIndex: i, name: rawName, price: parseFloat(itemMatch[2].replace(',', '')), id: itemMatch[3].trim(), hasVariants, score });
        }
      }
      
      parsedItems.sort((a, b) => b.score - a.score);

      if (parsedItems.length > 0 && parsedItems[0].score > 0) {
        const best = parsedItems[0];
        let variants: Array<{ group_id: string; variation_id: string }> = [];
        if (best.hasVariants) {
          for (let i = best.lineIndex + 1; i < lines.length && i <= best.lineIndex + 5; i++) {
            const line = lines[i];
            if (/^\d+\./.test(line)) break;
            const variantMatch = line.match(/Variants?\s*\([^)]*\):\s*\[(.+)/i);
            if (variantMatch) {
              const firstVariant = variantMatch[1].match(/\(group:\s*(\d+),\s*var:\s*(\d+)\)/);
              if (firstVariant) variants = [{ group_id: firstVariant[1], variation_id: firstVariant[2] }];
              break;
            }
          }
        }
        return {
          id: best.id,
          name: best.name.replace(/\s*\[.*?\]\s*$/, '').trim(),
          price: best.price,
          variants,
          score: best.score
        };
      }
      return null;
    };

    const foundMenuItems: Array<{ id: string, name: string, price: number, quantity: number, variants: any[] }> = [];

    for (const item of itemsToSearch) {
      emitLog('info', 'mcp', `Matching "${item.name}"...`);
      const parsed = parseMenuString(fullMenuStr, item.name);
      if (parsed) {
        foundMenuItems.push({
          id: parsed.id,
          name: parsed.name,
          price: parsed.price,
          quantity: item.quantity,
          variants: parsed.variants
        });
        emitLog('info', 'mcp', `Found: "${parsed.name}" (₹${parsed.price}) x${item.quantity}`);
      } else {
        throw new Error(`Could not find "${item.name}" on the menu. Try a different item name.`);
      }
    }

    if (foundMenuItems.length === 0) {
      throw new Error(`Could not find any of the requested items on the menu.`);
    }

    const combinedName = foundMenuItems.map(i => `${i.quantity}x ${i.name}`).join(', ');
    const combinedPrice = foundMenuItems.reduce((sum, i) => sum + (i.price * i.quantity), 0);

    activeSession.selectedItem = {
      id: foundMenuItems[0].id,
      name: combinedName,
      price: combinedPrice,
      defaultPrice: combinedPrice,
      isVeg: true,
    } as any;

    emitLog('info', 'agent', `Selected: ${combinedName} — Total: ₹${combinedPrice}`);
    emitDomainEvent('menu_loaded', {
      restaurant: selectedRestaurant.name,
      totalItems: foundMenuItems.length,
      categories: ['Search Results'],
    });

    // 5. Build Cart
    emitStateChange('building_cart');
    emitLog('info', 'mcp', `Adding items to cart...`);

    // Flush any existing cart first
    try {
      await mcpClient.flushFoodCart();
    } catch (_) {
      // Cart might already be empty
    }

    // Build cart items array
    const cartItemsPayload = foundMenuItems.map(item => {
      const cartItem: any = { menu_item_id: item.id, quantity: item.quantity };
      if (item.variants.length > 0) cartItem.variants = item.variants;
      return cartItem;
    });

    const cartResult = await mcpClient.updateFoodCart(
      selectedRestaurant.id,
      cartItemsPayload,
      address.id,
      selectedRestaurant.name
    );

    // Validate cart is not empty
    const cartStr = typeof cartResult === 'string' ? cartResult : (JSON.stringify(cartResult) || '');
    emitLog('info', 'mcp', `Cart result: ${cartStr ? cartStr.substring(0, 300) : 'none'}`);
    if (cartStr.toLowerCase().includes('cart is empty') || cartStr.toLowerCase().includes('cart updated.\\ncart is empty')) {
      throw new Error(`Failed to add items to cart — items may require variant/addon selection. Try a different item.`);
    }
    emitDomainEvent('cart_updated', { raw: cartResult });

    // The cart response's structuredContent carries the real item imageUrl —
    // swap the keyword-matched placeholder visual for the actual dish photo.
    try {
      const cartSC: any = mcpClient.lastStructuredContent;
      const scItems = cartSC?.data?.items || cartSC?.items;
      const realImage = Array.isArray(scItems) ? scItems.find((it: any) => it.imageUrl)?.imageUrl : null;
      if (realImage && typeof realImage === 'string') {
        // Swiggy serves Cloudinary URLs — request a high-res render, otherwise
        // the default catalog thumbnail looks blurry as a full-bleed background
        const highRes = realImage.replace('/image/upload/', '/image/upload/fl_lossy,f_auto,q_auto:best,w_1600/');
        broadcast({
          type: 'dish_visual',
          data: { imageUrl: highRes, dishName: foundMenuItems[0]?.name || activeSession.selectedItem?.name || 'Your order' },
        });
      }
    } catch (_) {}

    // 6. Fetch pre-coupon cart data for baseline totals
    let preCouponCartStr = '';
    try {
      const preCouponCart = await mcpClient.getFoodCart(address.id, selectedRestaurant.name);
      preCouponCartStr = typeof preCouponCart === 'string' ? preCouponCart : JSON.stringify(preCouponCart);
      console.log('[DEBUG] pre-coupon cart:', preCouponCartStr.substring(0, 500));
    } catch (e) {
      console.log('[DEBUG] pre-coupon cart fetch failed:', e);
    }

    // 6b. Apply Coupons
    emitStateChange('applying_coupons');
    emitLog('info', 'mcp', 'Fetching available coupons...');

    try {
      const couponsResult = await mcpClient.fetchFoodCoupons(selectedRestaurant.id, address.id);
      console.log('[DEBUG] fetchFoodCoupons raw result:', typeof couponsResult === 'string' ? couponsResult.substring(0, 500) : JSON.stringify(couponsResult));
      const couponsStr = typeof couponsResult === 'string' ? couponsResult : (JSON.stringify(couponsResult) || '');
      emitLog('info', 'mcp', `Coupons: ${couponsStr.substring(0, 300)}`);

      // Parse coupons from text
      // Swiggy MCP format: "  - FLAT125 [✅ APPLICABLE] — Save ₹125 on this order! (code: uuid)"
      // Also handles: "1. TRYNEW — Get ₹125 off | Min order ₹199"
      const parsedCoupons: Array<{ code: string; title: string; description: string; discount: string; minOrder: string; isApplicable: boolean; couponId?: string }> = [];

      let rawCouponsText = typeof couponsResult === 'string' ? couponsResult : '';
      if (!rawCouponsText && typeof couponsResult === 'object') {
         rawCouponsText = JSON.stringify(couponsResult).replace(/\\n/g, '\n');
      }

      console.log('[DEBUG] rawCouponsText:', rawCouponsText);

      if (rawCouponsText) {
        const lines = rawCouponsText.split('\n');
        for (const line of lines) {
          // Format 1: "  - FLAT125 [✅ APPLICABLE] — Save ₹125 on this order! (code: uuid)"
          const mcpMatch = line.match(/[-•]\s*(\S+)\s*\[([^\]]*)\]\s*[—–-]\s*(.+)/);
          if (mcpMatch) {
            const code = mcpMatch[1].trim();
            const statusBadge = mcpMatch[2].trim();
            const rest = mcpMatch[3].trim();
            const isApplicable = statusBadge.includes('APPLICABLE') && !statusBadge.includes('NOT');
            const discountMatch = rest.match(/₹\s*([\d,.]+)/);
            const couponIdMatch = rest.match(/\(code:\s*([^)]+)\)/i);

            parsedCoupons.push({
              code,
              title: rest.replace(/\(code:\s*[^)]+\)/i, '').trim(),
              description: rest,
              discount: discountMatch ? `₹${discountMatch[1]} off` : '',
              minOrder: '',
              isApplicable,
              couponId: couponIdMatch ? couponIdMatch[1].trim() : undefined,
            });
            continue;
          }

          // Format 2: "1. TRYNEW — Get ₹125 off | Min order ₹199"
          const numberedMatch = line.match(/^\d+\.\s*(\S+)\s*[—–-]\s*(.+)/);
          if (numberedMatch) {
            const code = numberedMatch[1].trim();
            const rest = numberedMatch[2].trim();
            const discountMatch = rest.match(/₹\s*[\d,.]+\s*(?:off|OFF)|[\d]+%\s*(?:off|OFF)/i);
            const minMatch = rest.match(/[Mm]in(?:imum)?\s*(?:order)?\s*₹?\s*([\d,.]+)/);
            const notApplicable = line.toLowerCase().includes('not applicable') || line.toLowerCase().includes('not valid');

            parsedCoupons.push({
              code,
              title: rest.split('|')[0]?.trim() || rest,
              description: rest,
              discount: discountMatch ? discountMatch[0] : '',
              minOrder: minMatch ? `Min ₹${minMatch[1]}` : '',
              isApplicable: !notApplicable,
            });
          }
        }
      }

      console.log('[DEBUG] parsedCoupons:', JSON.stringify(parsedCoupons));

      if (parsedCoupons.length > 0) {
        // Auto-apply the best applicable coupon
        const bestCoupon = parsedCoupons.find(c => c.isApplicable);
        if (bestCoupon) {
          emitLog('info', 'agent', `Auto-applying best coupon: ${bestCoupon.code} (${bestCoupon.discount || bestCoupon.title})`);

          try {
            const applyResult = await mcpClient.applyFoodCoupon(bestCoupon.code, address.id);
            const applyStr = typeof applyResult === 'string' ? applyResult : JSON.stringify(applyResult);
            console.log('[DEBUG] apply_food_coupon result:', applyStr);
            emitLog('info', 'mcp', `Coupon ${bestCoupon.code} applied: ${applyStr.substring(0, 200)}`);
            activeSession.appliedCoupon = bestCoupon.code;

            // Try to extract discount amount from result
            const savedMatch = applyStr.match(/Discount:\s*-?₹?([\d,.]+)/i) || applyStr.match(/sav(?:e|ing|ed)\s*₹?\s*([\d,.]+)/i) || applyStr.match(/₹\s*([\d,.]+)\s*(?:off|discount)/i);
            if (savedMatch) {
              activeSession.couponDiscount = parseFloat(savedMatch[1].replace(',', ''));
            }
            // Fallback: extract discount from coupon's own description/title
            if (!activeSession.couponDiscount && bestCoupon.discount) {
              const descMatch = bestCoupon.discount.match(/₹\s*([\d,.]+)/i);
              if (descMatch) {
                activeSession.couponDiscount = parseFloat(descMatch[1].replace(',', ''));
              }
            }
            if (!activeSession.couponDiscount && bestCoupon.title) {
              const titleMatch = bestCoupon.title.match(/₹\s*([\d,.]+)/i);
              if (titleMatch) {
                activeSession.couponDiscount = parseFloat(titleMatch[1].replace(',', ''));
              }
            }
          } catch (applyErr: any) {
            emitLog('warn', 'mcp', `Could not apply coupon ${bestCoupon.code}: ${applyErr.message}`);
          }
        } else {
          emitLog('info', 'agent', `Found ${parsedCoupons.length} coupons but none are applicable.`);
        }
      } else {
        emitLog('info', 'agent', 'No coupons found.');
      }
    } catch (couponErr: any) {
      emitLog('warn', 'mcp', `Could not fetch coupons: ${couponErr.message}`);
    }

    // 7. Verify Cart Total (with retry if empty after coupon)
    emitLog('info', 'mcp', 'Verifying final cart...');
    let finalCartStr = '';
    for (let retry = 0; retry < 3; retry++) {
      const finalCartResult = await mcpClient.getFoodCart(address.id, selectedRestaurant.name);
      finalCartStr = typeof finalCartResult === 'string' ? finalCartResult : JSON.stringify(finalCartResult);
      if (!finalCartStr.toLowerCase().includes('cart is empty')) break;
      if (retry < 2) {
        console.log(`[DEBUG] getFoodCart returned empty (attempt ${retry + 1}), retrying in 1s...`);
        await new Promise(r => setTimeout(r, 1000));
      }
    }
    // If still empty after retries, use pre-coupon cart data
    if (finalCartStr.toLowerCase().includes('cart is empty') && preCouponCartStr && !preCouponCartStr.toLowerCase().includes('cart is empty')) {
      console.log('[DEBUG] Using pre-coupon cart data as fallback');
      finalCartStr = preCouponCartStr;
    }
    console.log('[DEBUG] getFoodCart final result:', finalCartStr);
    emitLog('info', 'agent', `Final cart: ${finalCartStr.substring(0, 300)}`);
    
    // Try to extract total from the cart text
    let cartTotal = combinedPrice;
    let itemTotal = combinedPrice;
    let hasItemTotal = false;

    // Extract available payment methods via the dedicated get_payment_options tool
    let paymentMethod: string | null = null;
    let availablePaymentMethods: PaymentOption[] = [];

    try {
      const paymentResult = await mcpClient.getPaymentOptions(activeSession.addressId || undefined);
      console.log('[DEBUG] get_payment_options result:', typeof paymentResult === 'string' ? paymentResult : JSON.stringify(paymentResult));
      availablePaymentMethods = parsePaymentOptions(paymentResult);
      if (availablePaymentMethods.length > 0) {
        emitLog('info', 'agent', `💳 Payment options: ${availablePaymentMethods.map(m => m.name).join(', ')}`);
      }
    } catch (err) {
      console.log('[DEBUG] get_payment_options not available, falling back to cart text parsing:', err);
    }

    // Fallback: parse payment methods from cart text (legacy behavior)
    if (availablePaymentMethods.length === 0) {
      availablePaymentMethods = parsePaymentOptions(finalCartStr);
    }

    if (availablePaymentMethods.length === 0) {
      availablePaymentMethods = [{ name: 'Cash on Delivery', type: 'Cash' }];
      paymentMethod = 'Cash on Delivery';
      emitLog('info', 'agent', 'Could not detect payment methods. Defaulting to Cash on Delivery.');
    } else {
      paymentMethod = availablePaymentMethods[0].name;
      activeSession.intentApp = availablePaymentMethods[0].intentApp || null;
      activeSession.generateUPIQR = availablePaymentMethods[0].type === 'QR';
    }

    // Scheduled orders can't use UPI/QR — those require the user to pay the
    // moment the order is placed, which happens unattended after the wait.
    // Restrict to Cash on Delivery and tell the user up front.
    const schedTarget = activeSession.intent?.targetDeliveryTimeMin;
    const isScheduledOrder = getEnableRealOrder() && !!schedTarget && schedTarget > (selectedRestaurant.deliveryTime || 30);
    if (isScheduledOrder) {
      const cashOption = availablePaymentMethods.find(o => o.type === 'Cash')
        || { name: 'Cash on Delivery', type: 'Cash' as const };
      availablePaymentMethods = [cashOption];
      paymentMethod = cashOption.name;
      activeSession.intentApp = null;
      activeSession.generateUPIQR = false;
      emitLog('info', 'agent', `⏰ This order will be scheduled (target delivery in ${schedTarget} min). Payment defaults to Cash on Delivery — UPI/QR needs immediate payment and isn't available for scheduled orders.`);
    }

    activeSession.paymentMethod = paymentMethod;
    activeSession.availablePaymentMethods = availablePaymentMethods;

    if (finalCartStr) {
      try {
        activeSession.cart = parseCartDescription(finalCartStr);
        if (activeSession.cart) {
          // Keep the correct parsed prices, but overwrite the item names with the matched menu items
          // to prevent mock data (e.g. Dindigul Chicken Biryani) from showing.
          activeSession.cart.items = foundMenuItems.map(i => ({
            itemId: i.id,
            name: i.name,
            price: i.price,
            quantity: i.quantity,
          }));

          cartTotal = activeSession.cart.total || combinedPrice;
          itemTotal = activeSession.cart.subtotal || combinedPrice;
          hasItemTotal = activeSession.cart.subtotal > 0;
        }
      } catch (err) {
        console.error('[DEBUG] Failed to parse final cart string:', err);
      }

      // Fallback to regex if parsing failed or didn't extract item total
      if (!hasItemTotal) {
        // First try to find "To Pay" or "Grand Total"
        const toPayMatch = finalCartStr.match(/(?:to pay|grand total|order total|new total)[:\s]*₹?\s*([\d,.]+)/i);
        if (toPayMatch) {
          cartTotal = parseFloat(toPayMatch[1].replace(',', ''));
        } else {
          // Fallback: look for "Total" that is NOT "Item Total"
          const genericTotalMatch = finalCartStr.match(/(?<![Ii]tem\s)\btotal\b[:\s]*₹?\s*([\d,.]+)/i);
          if (genericTotalMatch) cartTotal = parseFloat(genericTotalMatch[1].replace(',', ''));
        }
        
        const itemTotalMatch = finalCartStr.match(/item total[:\s]*₹?\s*([\d,.]+)/i);
        if (itemTotalMatch) {
          itemTotal = parseFloat(itemTotalMatch[1].replace(',', ''));
          hasItemTotal = true;
        } else {
          itemTotal = cartTotal + (activeSession.couponDiscount || 0); // fallback assumption
        }
      }
    }

    activeSession.orderTotal = cartTotal;

    // 8. Request AP2 Authorization
    emitStateChange('requesting_ap2');
    emitLog('info', 'ap2', 'Dispatching Payment Authorization Request...');
    const quantityForAp2 = activeSession.intent?.quantity || 1;
    const discountAmount = activeSession.couponDiscount || 0;
    
    // We want the AP2 modal to show:
    // Amount (before discount)
    // Discount
    // To Pay (Final Total)
    // If the cart doesn't give us itemTotal, we assume Amount = ToPay + Discount
    const amountBeforeDiscount = hasItemTotal ? itemTotal : cartTotal + discountAmount;
    
    emitDomainEvent('ap2_required', {
      merchant: selectedRestaurant.name,
      amount: amountBeforeDiscount,
      item: activeSession.selectedItem?.name || 'Items',
      restaurant: selectedRestaurant.name,
      deliveryTime: selectedRestaurant.deliveryTime,
      paymentMethod: activeSession.paymentMethod || 'Swiggy Money',
      availablePaymentMethods,
      coupon: activeSession.appliedCoupon,
      discount: discountAmount,
      toPay: cartTotal,
      subtotal: activeSession.cart?.subtotal,
      deliveryFee: activeSession.cart?.deliveryFee,
      taxes: activeSession.cart?.taxes,
      scheduled: isScheduledOrder,
      paymentNote: isScheduledOrder
        ? `Scheduled order (target delivery in ${schedTarget} min) — payment defaults to Cash on Delivery.`
        : undefined,
    });

    emitLegacySession();
    // Pipeline pauses here — waiting for /api/ap2-authorize

  } catch (err: any) {
    activeSession.state = 'error';
    activeSession.error = err.message;
    emitStateChange('error');
    emitLog('error', 'agent', `Pipeline failed: ${err.message}`);
    emitDomainEvent('pipeline_error', { error: err.message });
    emitLegacySession();
  }
}

// ─── Pipeline: REST Fallback (SwiggyScraper) ──────────────────────────────────

async function runRESTFallbackPipeline(message: string) {
  activeSession = freshSession();
  emitStateChange('analyzing');
  emitLog('info', 'agent', `Processing request (REST fallback): "${message}"`);

  // Fetch directives & check veg constraints on prompt
  const directives = await getAgentDirectives();
  try {
    validatePromptForVeg(message, directives);
  } catch (err: any) {
    emitLog('error', 'agent', err.message);
    emitStateChange('error');
    activeSession.state = 'error';
    activeSession.error = err.message;
    emitDomainEvent('pipeline_error', { error: err.message });
    throw err;
  }

  const intent = parseIntent(message)!;
  activeSession.intent = intent;

  // Emit dish visual for infographic
  emitDishVisual(message, intent.specificItem || intent.query);
  emitDomainEvent('intent_parsed', intent);

  if (!process.env.SWIGGY_SESSION) {
    activeSession.state = 'error';
    activeSession.error = 'No SWIGGY_SESSION in .env — cannot use REST fallback.';
    emitStateChange('error');
    emitLog('error', 'rest', 'No Swiggy session cookie configured.');
    return;
  }

  try {
    // Init scraper
    emitStateChange('resolving_address');
    emitLog('info', 'rest', 'Initializing Swiggy REST API scraper...');
    emitToolCall('swiggy_init', 'calling', {});
    const initStart = Date.now();

    restScraper = new SwiggyScraper();
    await restScraper.init(process.env.SWIGGY_SESSION);

    emitToolCall('swiggy_init', 'success', { durationMs: Date.now() - initStart });
    emitLog('info', 'rest', 'Swiggy REST session initialized.');
    emitDomainEvent('address_resolved', { label: 'From session cookie' });

    // Search Restaurants
    emitStateChange('searching_restaurants');
    const searchKey = intent.specificRestaurant || intent.specificItem || intent.query;
    emitLog('info', 'rest', `Searching for "${searchKey}"...`);
    emitToolCall('search_restaurants', 'calling', { query: searchKey });
    const searchStart = Date.now();

    const liveRestaurants = await restScraper.searchRestaurants(searchKey);

    emitToolCall('search_restaurants', 'success', {
      durationMs: Date.now() - searchStart,
      data: { count: liveRestaurants.length },
    });

    if (liveRestaurants.length === 0) {
      throw new Error(`No restaurants found for "${searchKey}" on Swiggy.`);
    }

    emitLog('info', 'rest', `Found ${liveRestaurants.length} restaurant(s).`);

    // Pick best
    let candidateRestaurants = liveRestaurants;
    if (is4PlusRatingDirectiveActive(directives)) {
      const fourPlus = liveRestaurants.filter(r => (r.rating || 0) >= 4.0);
      if (fourPlus.length > 0) {
        candidateRestaurants = fourPlus;
        emitLog('info', 'rest', `Filtering for restaurants with 4+ rating (retained ${fourPlus.length} of ${liveRestaurants.length}).`);
      } else {
        emitLog('warn', 'rest', `4+ rating directive active, but no restaurants have rating >= 4.0.`);
      }
    }

    let bestRestaurant = candidateRestaurants[0];
    if (intent.specificRestaurant) {
      const targetName = intent.specificRestaurant.toLowerCase();
      const unfilteredExact = liveRestaurants.find(r =>
        r.restaurant.toLowerCase().includes(targetName)
      );
      
      if (unfilteredExact) {
        const isSatisfied = candidateRestaurants.some(c => c.restaurantId === unfilteredExact.restaurantId);
        if (isSatisfied) {
          bestRestaurant = unfilteredExact;
        } else if (is4PlusRatingDirectiveActive(directives)) {
          const errMsg = `Order blocked: "${unfilteredExact.restaurant}" has a rating of ${unfilteredExact.rating}★, which violates your directive to always look for 4+ rating.`;
          emitLog('error', 'agent', errMsg);
          emitStateChange('error');
          throw new Error(errMsg);
        }
      }
    }

    activeSession.selectedRestaurant = {
      id: bestRestaurant.restaurantId,
      name: bestRestaurant.restaurant,
      rating: bestRestaurant.rating,
      deliveryTime: bestRestaurant.deliveryTime,
      costForTwo: 0,
      cuisines: [],
      isOpen: true,
    };

    emitDomainEvent('restaurant_found', {
      id: bestRestaurant.restaurantId,
      name: bestRestaurant.restaurant,
      rating: bestRestaurant.rating,
      deliveryTime: bestRestaurant.deliveryTime,
    });

    // Fetch Menu + Select Item
    emitStateChange('fetching_menu');
    const itemQuery = intent.specificItem || 'Recommended';
    emitLog('info', 'rest', `Fetching menu for ${bestRestaurant.restaurant}...`);
    emitToolCall('get_restaurant_menu', 'calling', { restaurantId: bestRestaurant.restaurantId });
    const menuStart = Date.now();

    const itemDetails = await restScraper.getMenuAndSelect(
      bestRestaurant.restaurantId,
      bestRestaurant.restaurant,
      itemQuery
    );

    emitToolCall('get_restaurant_menu', 'success', {
      durationMs: Date.now() - menuStart,
      data: { item: itemDetails.itemName, price: itemDetails.price },
    });

    // Validate restaurant and item against vegetarian constraints
    if (isVegDirectiveActive(directives)) {
      if (!itemDetails.healthy) {
        throw new Error(`Order blocked: "${itemDetails.itemName}" is non-vegetarian, which violates your "strictly vegetarian" directive.`);
      }
      if (!itemDetails.isPureVeg) {
        throw new Error(`Order blocked: "${bestRestaurant.restaurant}" is a non-vegetarian restaurant, which violates your "strictly vegetarian" directive.`);
      }
    }

    const qty = intent.quantity || 1;
    const finalPrice = itemDetails.price * qty;

    activeSession.selectedItem = {
      id: itemDetails.itemId,
      name: qty > 1 ? `${qty}x ${itemDetails.itemName}` : itemDetails.itemName,
      price: finalPrice,
      isVeg: itemDetails.healthy,
    };

    emitLog('info', 'rest', `Selected: ${itemDetails.itemName} at ₹${itemDetails.price} x${qty} (Total: ₹${finalPrice})`);
    emitDomainEvent('menu_loaded', {
      restaurant: bestRestaurant.restaurant,
      selectedItem: itemDetails.itemName,
    });

    // Build Cart (simulated for REST mode)
    emitStateChange('building_cart');
    emitLog('info', 'rest', 'Building cart...');
    activeSession.cart = {
      items: [{
        itemId: itemDetails.itemId,
        name: itemDetails.itemName,
        price: itemDetails.price,
        quantity: qty,
      }],
      subtotal: finalPrice,
      deliveryFee: 0,
      taxes: 0,
      total: finalPrice,
    };
    emitDomainEvent('cart_updated', activeSession.cart);

    // Check budget
    if (itemDetails.price > intent.budget) {
      throw new Error(`Item ₹${itemDetails.price} exceeds budget ₹${intent.budget}.`);
    }
    if (itemDetails.price > 1000) {
      throw new Error(`Item ₹${itemDetails.price} exceeds ₹1000 COD limit.`);
    }

    // Skip coupons in REST fallback mode
    emitStateChange('applying_coupons');
    emitLog('info', 'rest', 'Coupon application not available in REST fallback mode.');

    // Request AP2
    emitStateChange('requesting_ap2');
    emitLog('info', 'ap2', 'Dispatching Payment Authorization Request...');
    emitDomainEvent('ap2_required', {
      merchant: bestRestaurant.restaurant,
      amount: finalPrice,
      item: qty > 1 ? `${qty}x ${itemDetails.itemName}` : itemDetails.itemName,
      restaurant: bestRestaurant.restaurant,
      deliveryTime: bestRestaurant.deliveryTime,
      paymentMethod: 'Swiggy Money',
      subtotal: finalPrice,
      deliveryFee: 0,
      taxes: 0,
      toPay: finalPrice,
    });

    emitLegacySession();

  } catch (err: any) {
    activeSession.state = 'error';
    activeSession.error = err.message;
    emitStateChange('error');
    emitLog('error', 'rest', `Pipeline failed: ${err.message}`);
    emitDomainEvent('pipeline_error', { error: err.message });
    emitLegacySession();

    if (restScraper) {
      await restScraper.close();
      restScraper = null;
    }
  }
}

// ─── AP2 Post-Approval: Place Order ───────────────────────────────────────────

async function executeOrderAfterAP2() {
  const targetTime = activeSession.intent?.targetDeliveryTimeMin;
  const eta = activeSession.selectedRestaurant?.deliveryTime || 30;
  console.log('[DEBUG] executeOrderAfterAP2 entered:', {
    realOrder: getEnableRealOrder(),
    targetTime,
    eta,
    addressId: activeSession.addressId,
    paymentMethod: activeSession.paymentMethod,
    intentApp: activeSession.intentApp,
    generateUPIQR: activeSession.generateUPIQR,
  });
  
  // Only schedule a wait if real orders are enabled — in cart-only mode,
  // items are already in the Swiggy cart from the pipeline, so waiting is pointless.
  const isRealOrder = getEnableRealOrder();
  
  // UPI intent / QR payments require the user to pay the moment the order is
  // placed, so a scheduled wait would just show the QR ~30+ min later with
  // nobody watching. Place immediately instead.
  const isInteractivePayment = !!activeSession.intentApp ||
    activeSession.generateUPIQR ||
    (activeSession.paymentMethod || '').toLowerCase().includes('upi') ||
    (activeSession.paymentMethod || '').toLowerCase().includes('qr');

  try {
    if (isRealOrder && targetTime && targetTime > eta && isInteractivePayment) {
      emitLog('info', 'agent', `⚠️ UPI/QR payment must be completed right away — placing the order now instead of scheduling it (you asked for delivery in ${targetTime} min; restaurant ETA is ${eta} min). Use Cash on Delivery for scheduled orders.`);
    } else if (isRealOrder && targetTime && targetTime > eta) {
      const waitTimeMin = targetTime - eta;
      const waitTimeMs = waitTimeMin * 60 * 1000;

      scheduledOrderAbort = new AbortController();
      const signal = scheduledOrderAbort.signal;

      emitStateChange('scheduling_order');
      emitLog('info', 'agent', `Order scheduled. Waiting ${waitTimeMin} min to place order (Target delivery in ${targetTime} min, Restaurant ETA is ${eta} min).`);
      emitDomainEvent('order_scheduled', { waitTimeMs, targetTime, eta, waitTimeMin });

      await cancellableSleep(waitTimeMs, signal);
      scheduledOrderAbort = null;
    } else if (!isRealOrder && targetTime && targetTime > eta) {
      emitLog('info', 'agent', `⏰ Scheduling not available in cart-only mode. Items are already in your Swiggy cart — open the app to checkout when you're ready.`);
    }

    emitStateChange('placing_order');
    emitLog('info', 'agent', 'Placing order...');

    if (mcpClient.useMCP && mcpClient.connected) {
      const addressId = activeSession.addressId;
      if (!addressId) throw new Error('No address ID in session — cannot place order.');

      if (!isRealOrder) {
        // ── Cart-only mode: items are in the Swiggy cart, but we don't place the order ──
        emitLog('info', 'agent', '🛒 CART-ONLY MODE — items added to your Swiggy cart. Open the Swiggy app to complete checkout.');
        emitLog('info', 'agent', 'Set ENABLE_REAL_ORDER=true in .env to place real orders.');

        const orderEta = activeSession.selectedRestaurant?.deliveryTime || 30;
        const itemTotal = activeSession.selectedItem?.price || activeSession.selectedItem?.defaultPrice || 0;
        const discountAmount = activeSession.couponDiscount || 0;
        const deliveryFee = activeSession.cart?.deliveryFee || 0;
        const taxes = activeSession.cart?.taxes || 0;
        const toPay = activeSession.cart?.total || (itemTotal - discountAmount + deliveryFee + taxes);

        activeSession.orderEta = orderEta;
        activeSession.orderTotal = toPay;

        const isUPI = activeSession.paymentMethod?.toLowerCase().includes('upi') || 
                      !!activeSession.intentApp || 
                      activeSession.generateUPIQR;
        if (isUPI) {
          emitStateChange('pending_payment');
          emitLog('info', 'mcp', `[SIMULATION] Payment pending. Please complete payment inside your UPI app.`);
          const mockUpiUrl = `upi://pay?pa=swiggymcp@icici&pn=Swiggy%20MCP&am=${toPay}&tr=SIM-${Date.now()}&cu=INR&tn=MealOS%20Checkout`;
          emitDomainEvent('payment_pending', {
            orderId: `SIM-ORD-${Date.now()}`,
            paasId: `SIM-PAAS-${Date.now()}`,
            paymentUrl: mockUpiUrl,
            paymentMethod: activeSession.paymentMethod,
            intentApp: activeSession.intentApp,
            qrRequested: !!activeSession.generateUPIQR,
          });

          // Simulate polling for 10 seconds, then success
          emitLog('info', 'mcp', `[SIMULATION] Polling payment status...`);
          await new Promise(resolve => setTimeout(resolve, 5000));
          emitLog('info', 'mcp', `[SIMULATION] Polling payment status...`);
          await new Promise(resolve => setTimeout(resolve, 5000));
          emitLog('info', 'mcp', `[SIMULATION] UPI Payment Success! Confirming order...`);
        }

        emitDomainEvent('cart_ready', {
          restaurant: activeSession.selectedRestaurant?.name || '',
          restaurantId: activeSession.selectedRestaurant?.id || '',
          deliveryTime: orderEta,
          items: (activeSession.cart?.items || []).length > 0
            ? activeSession.cart!.items.map(i => ({ name: i.name, price: i.price, quantity: i.quantity }))
            : [{ name: activeSession.selectedItem?.name || 'Items', price: itemTotal, quantity: activeSession.intent?.quantity || 1 }],
          itemTotal,
          coupon: activeSession.appliedCoupon || null,
          couponDiscount: discountAmount,
          deliveryFee,
          taxes,
          toPay,
        });

        emitStateChange('completed');

      } else {
        // ── Real order mode ──
        emitLog('info', 'mcp', 'Placing REAL order via MCP...');
        console.log('[DEBUG] Calling mcpClient.placeFoodOrder with:', {
          addressId,
          paymentMethod: activeSession.paymentMethod || 'Swiggy Money',
          intentApp: activeSession.intentApp,
          generateUPIQR: activeSession.generateUPIQR,
          vpa: activeSession.vpa
        });
        const orderResult = await mcpClient.placeFoodOrder(
          addressId,
          activeSession.paymentMethod || 'Swiggy Money',
          activeSession.intentApp || undefined,
          activeSession.generateUPIQR || undefined,
          activeSession.vpa || undefined
        );
        console.log('[DEBUG] mcpClient.placeFoodOrder returned:', orderResult);

        // Log the raw response regardless of type
        const rawResultStr = typeof orderResult === 'string' ? orderResult : JSON.stringify(orderResult, null, 2);
        console.log(`[place_food_order] RAW RESPONSE:`, rawResultStr);
        emitLog('info', 'mcp', `Order result: ${rawResultStr.substring(0, 800)}`);

        // UPI/QR orders come back as PENDING_PAYMENT — that is the expected
        // "waiting for user to pay" state, NOT a failure (the message contains
        // phrases like "NOT placed yet" that would trip the failure check below).
        const isPendingPayment = rawResultStr.includes('PENDING_PAYMENT') ||
          (typeof orderResult === 'object' && orderResult?.status === 'PENDING_PAYMENT');

        // Check if the order actually failed
        const lowerResult = rawResultStr.toLowerCase();
        if (!isPendingPayment && (
            lowerResult.includes('failed') || lowerResult.includes('error') || lowerResult.includes('could not') ||
            lowerResult.includes('unable') || lowerResult.includes('not placed') || lowerResult.includes('unsuccessful') ||
            lowerResult.includes('rejected') || lowerResult.includes('denied') || lowerResult.includes('payment failed') ||
            lowerResult.includes('not successful') || lowerResult.includes('try again') || lowerResult.includes('unsupported') ||
            lowerResult.includes('invalid') || lowerResult.includes('not available') || lowerResult.includes('something went wrong') ||
            lowerResult.includes('please use'))) {
          throw new Error(`Swiggy order failed: ${rawResultStr.substring(0, 500)}`);
        }

        // Parse order details from the response
        let orderId = `MCP-${Date.now()}`;
        let orderEta = activeSession.selectedRestaurant?.deliveryTime || 30;
        let orderTotal = activeSession.selectedItem?.price || 0;
        let paasId = '';
        let paymentUrl = '';
        let cartId = '';
        let orderLat: number | undefined;
        let orderLng: number | undefined;

        // Prefer machine-readable fields from MCP structuredContent — the text
        // reply doesn't include orderId/paasId/cartId/lat/lng for UPI orders,
        // and confirm_order requires them to be echoed back.
        const sc: any = mcpClient.lastStructuredContent;
        if (sc) {
          const scData = sc.data && typeof sc.data === 'object' ? sc.data : sc;
          orderId = scData.orderId || scData.order_id || orderId;
          paasId = scData.paasId || scData.paas_id || scData.transactionId || '';
          cartId = scData.cartId || scData.cart_id || '';
          // Prefer the raw UPI intent URI — scanning it opens any UPI app directly
          paymentUrl = scData.upiIntentUrl || scData.paymentLink || scData.paymentUrl || scData.deeplink || scData.bridgeUrl || scData.qrLink || '';
          if (scData.lat !== undefined) orderLat = Number(scData.lat);
          if (scData.lng !== undefined) orderLng = Number(scData.lng);
          if (scData.total || scData.amount) orderTotal = scData.total || scData.amount;
        }

        if (typeof orderResult === 'string') {
          const idMatch = orderResult.match(/order\s*(?:id|ID|#)[:\s]*([A-Za-z0-9-]+)/i);
          if (idMatch && orderId.startsWith('MCP-')) orderId = idMatch[1];
          const etaMatch = orderResult.match(/(\d+)\s*min/i);
          if (etaMatch) orderEta = parseInt(etaMatch[1]);
          const totalMatch = orderResult.match(/(?:total|amount)[:\s]*₹?\s*([\d,.]+)/i);
          if (totalMatch) orderTotal = parseFloat(totalMatch[1].replace(',', ''));
          const paasMatch = orderResult.match(/(?:paasId|transactionId|paas_id)["':\s]+([A-Za-z0-9_-]{6,})/i);
          if (paasMatch && !paasId) paasId = paasMatch[1];
          // "💳 Payment link: https://mcp.swiggy.com/deeplink-redirect?link=..."
          if (!paymentUrl) {
            const linkMatch = orderResult.match(/payment\s*link[:\s]+(https?:\/\/[^\s"'<>)]+)/i)
              || orderResult.match(/(https?:\/\/[^\s"'<>)]*deeplink[^\s"'<>)]*)/i);
            if (linkMatch) paymentUrl = linkMatch[1];
          }
          const upiMatch = orderResult.match(/(upi:\/\/[^\s"'>]+)/i);
          if (upiMatch) paymentUrl = upiMatch[1];
        } else if (orderResult) {
          orderId = orderResult.orderId || orderId;
          orderEta = orderResult.eta || orderEta;
          orderTotal = orderResult.total || orderTotal;
          paasId = orderResult.paasId || paasId;
          paymentUrl = orderResult.paymentUrl || paymentUrl;
        }
        console.log('[DEBUG] Parsed order fields:', { orderId, paasId, cartId, paymentUrl: paymentUrl.substring(0, 80), orderLat, orderLng });

        activeSession.orderId = orderId;
        activeSession.orderEta = orderEta;
        activeSession.orderTotal = orderTotal;

        const isUPI = activeSession.paymentMethod?.toLowerCase().includes('upi') || 
                      !!activeSession.intentApp || 
                      activeSession.generateUPIQR ||
                      rawResultStr.includes('PENDING_PAYMENT') || 
                      (typeof orderResult === 'object' && orderResult?.status === 'PENDING_PAYMENT');

        if (isUPI) {
          emitStateChange('pending_payment');
          emitLog('info', 'mcp', `Payment pending. Please complete payment inside your UPI app.`);
          emitDomainEvent('payment_pending', {
            orderId,
            paasId,
            paymentUrl: paymentUrl || activeSession.intentApp || '',
            paymentMethod: activeSession.paymentMethod,
            intentApp: activeSession.intentApp,
            qrRequested: !!activeSession.generateUPIQR,
          });

          // Start polling checkPaymentStatus in background
          let paid = false;
          const maxPolls = 60; // 5 mins
          const intervalMs = 5000;
          for (let poll = 0; poll < maxPolls; poll++) {
            await new Promise(resolve => setTimeout(resolve, intervalMs));
            emitLog('info', 'mcp', `Checking payment status... (${poll + 1}/${maxPolls})`);

            try {
              const statusResult = await mcpClient.checkPaymentStatus(paasId, orderId, addressId, cartId || undefined, orderLat, orderLng);
              const statusStr = typeof statusResult === 'string' ? statusResult : JSON.stringify(statusResult);
              console.log('[DEBUG] check_payment_status result:', statusStr);

              // Response shape: { status: "pending"|"success"|"failed", terminal,
              // isTerminalSuccess, isTerminalFailure, ... }. Never use plain
              // substring matching here — "isTerminalSuccess":false contains
              // the word SUCCESS and previously confirmed unpaid orders.
              const statusObj: any = mcpClient.lastStructuredContent
                || (typeof statusResult === 'object' && statusResult !== null ? statusResult : null);

              // The status response echoes confirm_order's required fields — keep them fresh
              if (statusObj) {
                if (statusObj.cartId) cartId = String(statusObj.cartId);
                if (statusObj.lat !== undefined) orderLat = Number(statusObj.lat);
                if (statusObj.lng !== undefined) orderLng = Number(statusObj.lng);
              }

              let isPaid = false;
              let isFailed = false;
              if (statusObj && (statusObj.status !== undefined || statusObj.isTerminalSuccess !== undefined)) {
                const statusVal = String(statusObj.status || '').toUpperCase();
                isPaid = statusObj.isTerminalSuccess === true || statusVal === 'SUCCESS' || statusVal === 'PAID';
                isFailed = statusObj.isTerminalFailure === true || statusVal === 'FAILED' || statusVal === 'FAILURE';
              } else {
                // Text fallback: only match an explicit status value, not field names
                const upper = statusStr.toUpperCase();
                isPaid = /"?STATUS"?\s*[:=]\s*"?(SUCCESS|PAID)\b/.test(upper) || /PAYMENT\s+(WAS\s+)?SUCCESSFUL/.test(upper);
                isFailed = /"?STATUS"?\s*[:=]\s*"?(FAILED|FAILURE)\b/.test(upper) || /PAYMENT\s+FAILED/.test(upper);
              }

              if (isPaid) {
                emitLog('info', 'mcp', `UPI Payment Success! Confirming order...`);
                // Confirm the order
                const confirmResult = await mcpClient.confirmOrder(
                  orderId,
                  addressId,
                  orderLat ?? activeSession.selectedRestaurant?.latitude,
                  orderLng ?? activeSession.selectedRestaurant?.longitude,
                  cartId || undefined,
                  paasId || undefined
                );
                console.log('[DEBUG] confirm_order result:', confirmResult);
                paid = true;
                break;
              } else if (isFailed) {
                emitLog('error', 'mcp', `UPI Payment Failed.`);
                throw new Error('UPI payment failed at payment gateway');
              }
            } catch (err: any) {
              emitLog('warn', 'mcp', `Payment status check failed: ${err.message}`);
            }
          }

          if (!paid) {
            // Confirm with failure status to clear Swiggy gateway state
            try {
              await mcpClient.confirmOrder(
                orderId,
                addressId,
                orderLat ?? activeSession.selectedRestaurant?.latitude,
                orderLng ?? activeSession.selectedRestaurant?.longitude,
                cartId || undefined,
                paasId || undefined
              );
            } catch (_) {}
            throw new Error('UPI payment confirmation timed out after 5 minutes.');
          }
        }

        emitLog('info', 'mcp', `Order placed! ID: ${orderId}, ETA: ${orderEta} min`);
        emitDomainEvent('order_placed', {
          orderId,
          eta: orderEta,
          total: orderTotal,
          restaurant: activeSession.selectedRestaurant?.name,
          item: activeSession.selectedItem?.name,
          subtotal: activeSession.cart?.subtotal,
          deliveryFee: activeSession.cart?.deliveryFee,
          taxes: activeSession.cart?.taxes,
          coupon: activeSession.appliedCoupon,
          discount: activeSession.couponDiscount,
        });

        // Track order
        emitStateChange('tracking');
        emitLog('info', 'mcp', 'Fetching tracking info...');

        try {
          const tracking = await mcpClient.trackFoodOrder(orderId);
          if (typeof tracking === 'string') {
            emitLog('info', 'mcp', `Tracking: ${tracking.substring(0, 300)}`);
          } else {
            emitDomainEvent('order_tracking', tracking);
          }
        } catch (trackErr: any) {
          emitLog('warn', 'mcp', `Tracking not yet available: ${trackErr.message}`);
        }
      }

    } else {
      // REST fallback: Swiggy checkout is not fully automated
      emitLog('info', 'rest', 'Simulating order placement (REST mode — real checkout requires payment gateway)...');

      activeSession.orderId = `SWG-${Date.now()}`;
      activeSession.orderEta = activeSession.selectedRestaurant?.deliveryTime || 30;
      activeSession.orderTotal = activeSession.cart?.total || activeSession.selectedItem?.price || 0;

      emitDomainEvent('order_placed', {
        orderId: activeSession.orderId,
        eta: activeSession.orderEta,
        total: activeSession.orderTotal,
        restaurant: activeSession.selectedRestaurant?.name,
        item: activeSession.selectedItem?.name,
        subtotal: activeSession.cart?.subtotal,
        deliveryFee: activeSession.cart?.deliveryFee,
        taxes: activeSession.cart?.taxes,
        coupon: activeSession.appliedCoupon,
        discount: activeSession.couponDiscount,
      });

      emitStateChange('tracking');
      emitLog('info', 'rest', 'Order placed in demo mode. Complete checkout on Swiggy app.');
    }

    // Save to SQLite
    if (activeSession.selectedItem && activeSession.selectedRestaurant) {
      await db.run(
        `INSERT INTO orders (order_id, restaurant, restaurant_id, item, item_id, amount, delivery_fee, taxes, total, delivery_time, coupon_code, coupon_discount, payment_method, status, eta, source, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          activeSession.orderId,
          activeSession.selectedRestaurant.name,
          activeSession.selectedRestaurant.id,
          activeSession.selectedItem.name,
          activeSession.selectedItem.id,
          activeSession.selectedItem.price || activeSession.selectedItem.defaultPrice || 0,
          activeSession.cart?.deliveryFee || 0,
          activeSession.cart?.taxes || 0,
          activeSession.orderTotal,
          activeSession.selectedRestaurant.deliveryTime,
          activeSession.appliedCoupon,
          activeSession.couponDiscount,
          activeSession.paymentMethod || 'Swiggy Money',
          'Placed',
          activeSession.orderEta,
          mcpClient.useMCP ? 'mcp' : 'rest',
          new Date().toISOString(),
        ]
      );
      emitLog('info', 'agent', 'Order saved to local database.');

      // Reconcile: fetch actual order details from Swiggy for real amounts
      if (mcpClient.useMCP && activeSession.orderId) {
        try {
          const details = await mcpClient.getFoodOrderDetails(activeSession.orderId);
          const detailsStr = typeof details === 'string' ? details : JSON.stringify(details);
          const actualTotalMatch = detailsStr.match(/(?:total|amount|to pay|grand total)[:\s]*₹?\s*([\d,.]+)/i);
          if (actualTotalMatch) {
            const actualTotal = parseFloat(actualTotalMatch[1].replace(',', ''));
            if (actualTotal > 0 && actualTotal !== activeSession.orderTotal) {
              await db.run(
                `UPDATE orders SET total = ?, status = 'Confirmed' WHERE order_id = ?`,
                actualTotal,
                activeSession.orderId
              );
              emitLog('info', 'agent', `Reconciled — Actual total ₹${actualTotal} (cart showed ₹${activeSession.orderTotal})`);
              activeSession.orderTotal = actualTotal;
            }
          }
        } catch (reconErr: any) {
          emitLog('warn', 'agent', `Reconciliation skipped — ${reconErr.message}`);
        }
      }
    }

    emitStateChange('completed');
    emitLog('info', 'agent', `Order complete! Track on your Swiggy app. ETA: ${activeSession.orderEta} min.`);
    emitLegacySession();

  } catch (err: any) {
    if (err instanceof OrderCancelledError) {
      // ── Cancellation by user ──
      scheduledOrderAbort = null;
      emitLog('info', 'agent', '🚫 Scheduled order CANCELLED by user before placement.');
      emitDomainEvent('order_cancelled', { reason: 'User cancelled scheduled order before placement.' });
      activeSession.state = 'idle';
      emitStateChange('idle');
      emitLegacySession();

      // Flush the Swiggy cart
      if (mcpClient.useMCP && mcpClient.connected) {
        try { await mcpClient.flushFoodCart(); } catch (_) {}
      }
      return;
    }

    console.error('[AP2] executeOrderAfterAP2 failed:', err);
    activeSession.state = 'error';
    activeSession.error = err.message;
    emitStateChange('error');
    emitLog('error', 'agent', `Order placement failed: ${err.message}`);
    emitDomainEvent('pipeline_error', { error: err.message });
    emitLegacySession();
  } finally {
    if (restScraper) {
      await restScraper.close();
      restScraper = null;
    }
  }
}

// ─── Routes ───────────────────────────────────────────────────────────────────

// MCP Connect
app.post('/api/mcp/connect', async (req, res) => {
  const { token, refreshToken } = req.body;
  if (!token) return res.status(400).json({ error: 'Token required' });

  try {
    mcpClient.oauthManager.setToken(token, refreshToken);
    mcpInstamartClient.oauthManager.setToken(token, refreshToken);
    await mcpClient.connect();
    await mcpInstamartClient.connect();
    res.json({ success: true, message: 'MCP connected' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// SSE Stream
app.get('/api/agent-stream', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
  });

  sseClients.push(res);
  // Send current state immediately
  emitLegacySession();

  // Heartbeat keeps the connection alive through the Vite dev proxy,
  // which otherwise drops idle SSE streams (client sees "SSE connection error").
  const heartbeat = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(heartbeat);
    }
  }, 15000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients = sseClients.filter(c => c !== res);
  });
});

// Chat: start the agent pipeline
app.post('/api/chat', async (req, res) => {
  const { message, domain } = req.body;
  if (!message) return res.status(400).json({ error: 'Message is required' });

  // Immediately respond — pipeline runs asynchronously
  res.json({ message: 'Agent workflow started.' });

  // Instamart Flow
  if (domain === 'instamart') {
    if (mcpInstamartClient.useMCP && mcpInstamartClient.connected) {
      runInstamartPipeline(message, {
        mcpClient: mcpInstamartClient,
        db,
        emitLog,
        emitStateChange,
        emitDomainEvent,
        getRealAddress: () => resolveAddressForPrompt(mcpInstamartClient, message),
        cancellableSleep,
        scheduledOrderAbort
      }).catch(err => {
        console.error('[Instamart Pipeline] Unhandled error:', err);
      });
    } else {
      emitLog('error', 'system', 'Instamart requires MCP to be connected.');
      emitStateChange('error');
    }
    return;
  }

  // Food Flow
  if (mcpClient.useMCP && mcpClient.connected) {
    // Check for Feast (multi-restaurant) intent first
    const feastOrders = parseFeastIntent(message);
    if (feastOrders && feastOrders.length >= 2) {
      console.log(`[Feast] Detected ${feastOrders.length} restaurant order:`, feastOrders.map(o => `${o.items.map(i => `${i.quantity}x ${i.name}`).join(', ')} from ${o.restaurantQuery}`).join(' + '));
      runFeastPipeline(message, feastOrders).catch(err => {
        console.error('[Feast Pipeline] Unhandled error:', err);
      });
    } else {
      runMCPPipeline(message).catch(err => {
        console.error('[Pipeline] Unhandled error:', err);
      });
    }
  } else {
    runRESTFallbackPipeline(message).catch(err => {
      console.error('[Pipeline] Unhandled error:', err);
    });
  }
});



// AP2 Authorization
app.post('/api/ap2-authorize', async (req, res) => {
  console.log('[DEBUG] POST /api/ap2-authorize received. current state:', activeSession.state, 'body:', req.body);
  const { approve, imData, paymentOption } = req.body;

  if (activeSession.state !== 'requesting_ap2') {
    console.log('[DEBUG] Rejecting ap2-authorize because activeSession.state is', activeSession.state);
    return res.status(400).json({ error: 'No active AP2 request' });
  }

  if (approve) {
    if (paymentOption) {
      activeSession.paymentMethod = paymentOption.name;
      activeSession.intentApp = paymentOption.intentApp || null;
      activeSession.generateUPIQR = paymentOption.type === 'QR';
      activeSession.vpa = paymentOption.vpa || null;
      emitLog('info', 'ap2', `Payment method authorized: ${paymentOption.name}`);
    }
    res.json({ success: true, message: 'AP2 Authorization Granted.' });
    emitLog('info', 'ap2', 'Authorization GRANTED by user.');

    // Route to Instamart, feast, or single-order execution
    if (imData) {
      scheduledOrderAbort = new AbortController();
      executeInstamartOrderAfterAP2({
        mcpClient: mcpInstamartClient,
        db,
        emitLog,
        emitStateChange,
        emitDomainEvent,
        getRealAddress: async () => {
          const addrs = await mcpInstamartClient.getAddresses();
          return getRealAddress(activeSession.addressId!, addrs) || addrs[0];
        },
        cancellableSleep,
        scheduledOrderAbort,
        enableRealOrder: getEnableRealInstamartOrder()
      }, imData).catch(err => {
        console.error('[Instamart AP2] Post-approval error:', err);
      });
    } else if (activeSession.feast?.enabled) {
      executeFeastAfterAP2().catch(err => {
        console.error('[Feast AP2] Post-approval error:', err);
      });
    } else {
      console.log('[DEBUG] ap2-authorize routing to executeOrderAfterAP2');
      executeOrderAfterAP2().catch(err => {
        console.error('[AP2] Post-approval error:', err);
      });
    }
  } else {
    res.json({ success: false, message: 'AP2 Authorization Declined.' });
    activeSession.state = 'idle';
    emitStateChange('idle');
    emitLog('info', 'ap2', 'Authorization DECLINED. Order cancelled.');
    emitLegacySession();

    if (restScraper) {
      await restScraper.close();
      restScraper = null;
    }

    // Flush MCP cart on decline
    if (mcpClient.useMCP && mcpClient.connected) {
      try {
        await mcpClient.flushFoodCart();
      } catch (_) {}
    }
  }
});

// Cancel Scheduled Order (before place_food_order is called)
app.post('/api/cancel-scheduled-order', (req, res) => {
  if (!scheduledOrderAbort) {
    return res.status(400).json({ error: 'No scheduled order to cancel.' });
  }
  scheduledOrderAbort.abort();
  scheduledOrderAbort = null;
  res.json({ success: true, message: 'Scheduled order cancelled.' });
});

// Order History
app.get('/api/orders', async (req, res) => {
  try {
    const orders = await db.all(`SELECT * FROM orders ORDER BY id DESC`);
    res.json(orders);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});
// ─── Hero Images (directive-aware) ────────────────────────────────────────────

app.get('/api/hero-images', async (req, res) => {
  try {
    const directives = await getAgentDirectives();
    const vegOnly = isVegDirectiveActive(directives);
    const filtered = vegOnly
      ? HERO_IMAGES.filter(h => h.isVeg)
      : HERO_IMAGES;
    res.json({ images: filtered.map(h => h.image) });
  } catch (err: any) {
    res.json({ images: HERO_IMAGES.map(h => h.image) });
  }
});

// ─── Order Tracking ───────────────────────────────────────────────────────────


app.get('/api/track/:orderId?', async (req, res) => {
  try {
    const orderId = req.params.orderId || activeSession.orderId;
    if (!orderId) {
      return res.status(400).json({ error: 'No order ID provided or active' });
    }

    if (!mcpClient.useMCP || !mcpClient.connected) {
      return res.json({
        orderId,
        status: 'placed',
        eta: activeSession.orderEta || 30,
        currentStep: 'confirmed',
        restaurant: activeSession.selectedRestaurant?.name || '',
        item: activeSession.selectedItem?.name || '',
        amount: activeSession.orderTotal || 0,
      });
    }

    const trackResult = await mcpClient.trackFoodOrder(orderId);
    const trackStr = typeof trackResult === 'string' ? trackResult : JSON.stringify(trackResult);

    // Parse tracking text response
    let status = 'placed';
    let eta = activeSession.orderEta || 30;
    let currentStep = 'confirmed';
    let riderName = '';
    let riderPhone = '';

    if (typeof trackResult === 'string') {
      const lower = trackResult.toLowerCase();
      if (lower.includes('delivered')) { status = 'delivered'; currentStep = 'delivered'; }
      else if (lower.includes('on the way') || lower.includes('out for delivery')) { status = 'on_the_way'; currentStep = 'on_the_way'; }
      else if (lower.includes('picked up') || lower.includes('picked-up')) { status = 'picked_up'; currentStep = 'picked_up'; }
      else if (lower.includes('preparing') || lower.includes('being prepared') || lower.includes('cooking')) { status = 'preparing'; currentStep = 'preparing'; }
      else if (lower.includes('confirmed') || lower.includes('placed')) { status = 'confirmed'; currentStep = 'confirmed'; }
      else if (lower.includes('no tracking') || lower.includes('not found') || lower.includes('error') || lower.includes('fail') || lower.includes('invalid')) {
        status = 'failed';
        currentStep = 'failed';
      }

      const etaMatch = trackResult.match(/(\d+)\s*min/i);
      if (etaMatch) eta = parseInt(etaMatch[1]);

      const riderMatch = trackResult.match(/rider[:\s]+([A-Za-z\s]+?)(?:\n|,|\||$)/i);
      if (riderMatch) riderName = riderMatch[1].trim();

      const phoneMatch = trackResult.match(/(?:phone|contact|call)[:\s]+([\d+\-\s]+)/i);
      if (phoneMatch) riderPhone = phoneMatch[1].trim();
    }

    res.json({
      orderId,
      status,
      eta,
      currentStep,
      riderName,
      riderPhone,
      restaurant: activeSession.selectedRestaurant?.name || '',
      item: activeSession.selectedItem?.name || '',
      amount: activeSession.orderTotal || 0,
      raw: trackStr.substring(0, 500),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Agent Chat (Post-Order Queries) ──────────────────────────────────────────

app.post('/api/agent-chat', async (req, res) => {
  const { orderId, message } = req.body;
  if (!message) return res.status(400).json({ error: 'Message is required' });

  try {
    const targetOrderId = orderId || activeSession.orderId;

    // Determine intent from message
    const lower = message.toLowerCase();
    let response = '';

    if (lower.includes('how long') || lower.includes('eta') || lower.includes('time') || lower.includes('when')) {
      // Get tracking info
      if (targetOrderId && mcpClient.useMCP && mcpClient.connected) {
        const tracking = await mcpClient.trackFoodOrder(targetOrderId);
        const trackStr = typeof tracking === 'string' ? tracking : JSON.stringify(tracking);
        const etaMatch = trackStr.match(/(\d+)\s*min/i);
        const eta = etaMatch ? parseInt(etaMatch[1]) : (activeSession.orderEta || 30);
        response = `Your order is estimated to arrive in about ${eta} minutes. ${trackStr.includes('preparing') ? 'The restaurant is currently preparing your food.' : trackStr.includes('on the way') ? 'Your food is on its way!' : ''}`;
      } else {
        response = `Your estimated delivery time is ${activeSession.orderEta || 30} minutes.`;
      }
    } else if (lower.includes('where') || lower.includes('status') || lower.includes('track')) {
      if (targetOrderId && mcpClient.useMCP && mcpClient.connected) {
        const tracking = await mcpClient.trackFoodOrder(targetOrderId);
        response = typeof tracking === 'string' ? tracking.substring(0, 400) : `Order ${targetOrderId} is being tracked.`;
      } else {
        response = `Your order ${targetOrderId || '(unknown)'} has been placed. Check the Swiggy app for live tracking.`;
      }
    } else if (lower.includes('rider') || lower.includes('delivery person') || lower.includes('driver')) {
      if (targetOrderId && mcpClient.useMCP && mcpClient.connected) {
        const tracking = await mcpClient.trackFoodOrder(targetOrderId);
        const trackStr = typeof tracking === 'string' ? tracking : JSON.stringify(tracking);
        const riderMatch = trackStr.match(/rider[:\s]+([^\n|,]+)/i);
        response = riderMatch
          ? `Your delivery partner is ${riderMatch[1].trim()}.`
          : 'Rider details are not yet available. They will be assigned once the restaurant finishes preparing your order.';
      } else {
        response = 'Rider information will be available once your food is picked up.';
      }
    } else if (lower.includes('order') && lower.includes('detail')) {
      if (targetOrderId && mcpClient.useMCP && mcpClient.connected) {
        const details = await mcpClient.getFoodOrderDetails(targetOrderId);
        response = JSON.stringify(details).substring(0, 500);
      } else {
        response = `Order: ${activeSession.selectedItem?.name || 'Unknown'} from ${activeSession.selectedRestaurant?.name || 'Unknown'}. Total: ₹${activeSession.orderTotal || 0}.`;
      }
    } else {
      response = `I can help with your order! Try asking: "How long will my order take?", "Where is my food?", or "What are the rider details?"`;
    }

    res.json({ response });
  } catch (err: any) {
    res.json({ response: `Sorry, I couldn't get that information right now: ${err.message}` });
  }
});

// ─── Restaurant Resolution ───────────────────────────────────────────────────────
let restaurantResolve: ((restaurant: any) => void) | null = null;

app.post('/api/select-restaurant', (req, res) => {
  const { restaurant } = req.body;
  if (!restaurant) return res.status(400).json({ error: 'Restaurant is required' });

  if (restaurantResolve) {
    emitLog('info', 'agent', `User selected restaurant: ${restaurant.name}`);
    restaurantResolve(restaurant);
    restaurantResolve = null;
    res.json({ success: true });
  } else {
    res.status(400).json({ error: 'No active restaurant resolution in progress' });
  }
});

// ─── Coupon Management ────────────────────────────────────────────────────────

// Coupon step resolver — the pipeline pauses here
let couponResolve: ((action: { type: 'apply' | 'skip'; code?: string }) => void) | null = null;

app.post('/api/apply-coupon', async (req, res) => {
  const { code } = req.body;
  if (!code) return res.status(400).json({ error: 'Coupon code is required' });

  try {
    if (!mcpClient.useMCP || !mcpClient.connected) {
      return res.status(400).json({ error: 'MCP not connected' });
    }

    const addressId = activeSession.addressId;
    const restaurantId = activeSession.selectedRestaurant?.id;
    if (!addressId || !restaurantId) {
      return res.status(400).json({ error: 'No active order session' });
    }

    emitLog('info', 'mcp', `Applying coupon: ${code}...`);
    const result = await mcpClient.applyFoodCoupon(code, addressId);
    const resultStr = typeof result === 'string' ? result : JSON.stringify(result);
    emitLog('info', 'mcp', `Coupon result: ${resultStr.substring(0, 200)}`);

    const isSuccess = !resultStr.toLowerCase().includes('failed') && !resultStr.toLowerCase().includes('error') && !resultStr.toLowerCase().includes('not applicable');

    if (isSuccess) {
      activeSession.appliedCoupon = code;
      // Try to extract discount
      const discountMatch = resultStr.match(/(?:discount|saved?|off)[:\s]*₹?\s*([\d,.]+)/i);
      if (discountMatch) activeSession.couponDiscount = parseFloat(discountMatch[1].replace(',', ''));
    }

    res.json({ success: isSuccess, message: resultStr.substring(0, 300) });

    // Resume pipeline
    if (couponResolve) {
      couponResolve({ type: 'apply', code });
      couponResolve = null;
    }
  } catch (err: any) {
    res.json({ success: false, message: err.message });
  }
});

app.post('/api/skip-coupon', (req, res) => {
  res.json({ success: true });
  emitLog('info', 'agent', 'Coupon step skipped by user.');

  if (couponResolve) {
    couponResolve({ type: 'skip' });
    couponResolve = null;
  }
});

// ─── Debug Routes (temporary) ─────────────────────────────────────────────────

app.get('/api/debug/tools', async (req, res) => {
  try {
    const tools = await mcpClient.listTools();
    res.json({ count: tools.length, tools: tools.map(t => ({ name: t.name, description: t.description })) });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/debug/addresses', async (req, res) => {
  try {
    const addresses = await mcpClient.getAddresses();
    res.json({ count: addresses.length, addresses });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/debug/restaurants', async (req, res) => {
  try {
    // using a hardcoded address ID from previous output, or getting the first one
    const addresses = await mcpClient.getAddresses();
    const addressId = req.query.addressId as string || (addresses.length > 0 ? addresses[0].id : '');
    const query = req.query.q as string || 'coffee';
    const restaurants = await mcpClient.searchRestaurants(addressId, query);
    res.json({ count: restaurants.length, restaurants });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Temporary debug: fetch raw menu format for any restaurant
app.get('/api/debug/menu', async (req, res) => {
  try {
    const addresses = await mcpClient.getAddresses();
    const addressId = req.query.addressId as string || (addresses.length > 0 ? addresses[0].id : '');
    const q = req.query.q as string || 'Biryani';
    const restaurants = await mcpClient.searchRestaurants(addressId, q);
    if (restaurants.length === 0) return res.json({ error: 'No restaurants found' });
    const rest = restaurants[0];
    const fullMenu = await mcpClient.getRestaurantMenu(rest.id, addressId);
    const menuStr = typeof fullMenu === 'string' ? fullMenu : JSON.stringify(fullMenu);
    const lines = menuStr.split('\n');
    res.json({
      restaurant: rest.name,
      id: rest.id,
      totalLines: lines.length,
      first30Lines: lines.slice(0, 30),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ─── OAuth Auth Routes ────────────────────────────────────────────────────────

// Step 1: Start the login flow — returns the Swiggy auth URL for the user
app.get('/api/auth/login', async (req, res) => {
  try {
    const authUrl = await mcpClient.oauthManager.getAuthorizationUrl();
    res.json({ authUrl });
  } catch (err: any) {
    console.error('[Auth] Login initiation failed:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Step 2: OAuth callback — Swiggy redirects here with ?code=...&state=...
app.get('/api/auth/callback', async (req, res) => {
  const { code, state } = req.query;

  if (!code) {
    return res.status(400).send('Missing authorization code');
  }

  try {
    await mcpClient.oauthManager.exchangeCode(code as string, state as string);
    console.log('[Auth] Token exchange successful! Connecting to MCP...');

    // Now connect to the MCP server with the fresh token
    await mcpClient.disconnect();
    await mcpClient.connect();

    // Redirect to the frontend with success
    res.send(`
      <html>
        <head><title>MealOS — Login Successful</title></head>
        <body style="background:#0a0a0a;color:#fff;font-family:system-ui;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">
          <div style="text-align:center">
            <h1 style="font-size:2rem;margin-bottom:1rem">✅ Logged into Swiggy</h1>
            <p style="color:#aaa">You can close this tab and return to MealOS.</p>
            <script>
              // Notify the parent window if opened as popup
              if (window.opener) {
                window.opener.postMessage({ type: 'swiggy-auth-success' }, '*');
                setTimeout(() => window.close(), 2000);
              }
            </script>
          </div>
        </body>
      </html>
    `);
  } catch (err: any) {
    console.error('[Auth] Token exchange failed:', err.message);
    res.status(500).send(`
      <html>
        <head><title>MealOS — Login Failed</title></head>
        <body style="background:#0a0a0a;color:#fff;font-family:system-ui;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">
          <div style="text-align:center">
            <h1 style="font-size:2rem;margin-bottom:1rem">❌ Login Failed</h1>
            <p style="color:#f87171">${err.message}</p>
            <p style="color:#aaa;margin-top:1rem">Please try again.</p>
          </div>
        </body>
      </html>
    `);
  }
});

// Check auth status
app.get('/api/auth/status', (req, res) => {
  res.json({
    authenticated: mcpClient.oauthManager.isAuthenticated,
    mcpConnected: mcpClient.connected,
    tokenExpiresIn: mcpClient.oauthManager.tokenExpiresIn,
  });
});

// Logout
app.post('/api/auth/logout', async (req, res) => {
  try {
    await mcpClient.oauthManager.logout();
    await mcpClient.disconnect();
    
    // Reset agent session completely
    activeSession = freshSession();
    emitStateChange('idle');
    emitLegacySession();
    
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// MCP + System Status
app.get('/api/status', (req, res) => {
  res.json({
    mcpConnected: mcpClient.connected,
    mode: mcpClient.mode,
    state: activeSession.state,
    hasSwiggySession: !!process.env.SWIGGY_SESSION,
    hasMCPCredentials: mcpClient.useMCP,
    authenticated: mcpClient.oauthManager.isAuthenticated,
    tokenExpiresIn: mcpClient.oauthManager.tokenExpiresIn,
  });
});

// ─── Settings & Profile ───────────────────────────────────────────────────────

app.get('/api/settings', async (req, res) => {
  try {
    const dirRow = await db.get('SELECT value FROM settings WHERE key = ?', ['directives']);
    const userRow = await db.get('SELECT value FROM settings WHERE key = ?', ['userName']);
    res.json({ 
      directives: dirRow?.value || '',
      userName: userRow?.value || ''
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/settings', async (req, res) => {
  try {
    const { directives, userName } = req.body;
    await db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', ['directives', directives || '']);
    if (userName !== undefined) {
      await db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', ['userName', userName || '']);
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/settings/toggle-real', async (req, res) => {
  try {
    const { enable } = req.body;
    const envPath = path.resolve(process.cwd(), '.env');
    let envContent = '';
    if (fs.existsSync(envPath)) {
      envContent = fs.readFileSync(envPath, 'utf8');
    }
    
    // Replace or append
    if (/^ENABLE_REAL_ORDER=/m.test(envContent)) {
      envContent = envContent.replace(/^ENABLE_REAL_ORDER=.*$/m, `ENABLE_REAL_ORDER=${enable}`);
    } else {
      envContent += `\nENABLE_REAL_ORDER=${enable}\n`;
    }
    
    fs.writeFileSync(envPath, envContent.trim() + '\n');
    res.json({ success: true, enableRealOrder: getEnableRealOrder() });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/profile', async (req, res) => {
  try {
    const userRow = await db.get('SELECT value FROM settings WHERE key = ?', ['userName']);
    let name = userRow?.value || '';

    if (!name) {
      if (mcpClient.connected) {
        try {
          const addresses = await mcpClient.getAddresses();
          if (addresses && addresses.length > 0) {
            const firstAddress = addresses[0].address || '';
            name = firstAddress.split(',')[0].trim() || 'Swiggy User';
          }
        } catch (e) {
          // ignore error fetching addresses
        }
      }
    }
    if (!name) name = 'Guest';

    let memory = [
      'Prefers quick deliveries during weekdays.',
      'Likes highly-rated restaurants.',
      'Usually orders late evening.'
    ]; // Dummy memory for now
    
    res.json({
      name,
      enableRealOrder: getEnableRealOrder(),
      memory
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Debug: list MCP tool schemas
app.get('/api/mcp-tools', async (req, res) => {
  try {
    const tools = await mcpClient.listTools();
    const toolName = req.query.tool as string | undefined;
    if (toolName) {
      const tool = tools.find(t => t.name === toolName);
      return res.json(tool || { error: `Tool '${toolName}' not found` });
    }
    res.json(tools);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Serve frontend static files in production
const frontendPath = path.join(__dirname, '../../frontend/dist');
app.use(express.static(frontendPath));

app.get('*', (req, res) => {
  res.sendFile(path.join(frontendPath, 'index.html'));
});

// ─── Startup ──────────────────────────────────────────────────────────────────

async function start() {
  await initDb();

  // Attempt MCP connection if we have a persisted token
  if (USE_MCP) {
    if (mcpClient.oauthManager.isAuthenticated) {
      console.log('[Startup] Found persisted Swiggy token. Connecting to MCP...');
      await mcpClient.connect();
    } else {
      console.log('[Startup] No Swiggy token found. Visit /api/auth/login to authenticate.');
      console.log('[Startup] MealOS will run in mock mode until you log in.');
    }
    if (mcpInstamartClient.oauthManager.isAuthenticated) {
      await mcpInstamartClient.connect();
    }
  } else {
    console.log('[Startup] MCP disabled (USE_MCP=false). Using REST fallback.');
  }

  app.listen(PORT, () => {
    console.log(`Backend server running on http://localhost:${PORT}`);
    console.log(`Mode: ${mcpClient.mode} | MCP Connected: ${mcpClient.connected}`);
    console.log(`Auth: ${mcpClient.oauthManager.isAuthenticated ? 'Authenticated' : 'Not authenticated'}`);
    console.log(`Food Orders: ${getEnableRealOrder() ? '✅ ENABLED' : '🛒 CART-ONLY (set ENABLE_REAL_ORDER=true to place real orders)'}`);
    console.log(`Instamart Orders: ${getEnableRealInstamartOrder() ? '✅ ENABLED' : '🛒 CART-ONLY (set ENABLE_REAL_INSTAMART_ORDER=true to place real orders)'}`);
  });
}

start();
