// mcpClient.ts — Typed MCP client wrapper for Swiggy Food MCP server
// Supports:
//   - Streamable HTTP transport to https://mcp.swiggy.com/food
//   - OAuth 2.1 + PKCE authentication (token store + auto-refresh on 401)
//   - useMCP flag: when false, falls back to SwiggyScraper REST API
//   - Timing/logging for every tool call (consumed by SSE pipeline in index.ts)

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface MCPToolCallLog {
  tool: string;
  status: 'calling' | 'success' | 'error';
  params?: Record<string, unknown>;
  data?: unknown;
  error?: string;
  durationMs?: number;
}

export type ToolCallLogger = (log: MCPToolCallLog) => void;

export interface Address {
  id: string;
  address: string;
  annotation: string;
  lat?: number;
  lng?: number;
}

export interface Restaurant {
  id: string;
  name: string;
  rating: number;
  deliveryTime: number;
  costForTwo: number;
  cuisines: string[];
  isOpen: boolean;
  cloudinaryImageId?: string;
  areaName?: string;
  sla?: Record<string, unknown>;
  latitude?: number;
  longitude?: number;
}

export interface MenuItem {
  id: string;
  name: string;
  price: number;
  defaultPrice?: number;
  description?: string;
  isVeg: boolean;
  category?: string;
  imageId?: string;
  ratings?: Record<string, unknown>;
}

export interface CartItem {
  itemId: string;
  quantity: number;
}

export interface Cart {
  restaurantId?: string;
  restaurantName?: string;
  items: Array<{
    itemId: string;
    name: string;
    price: number;
    quantity: number;
  }>;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
}

export interface Coupon {
  code: string;
  title: string;
  description: string;
  discount: number;
  minOrderValue?: number;
  maxDiscount?: number;
  isApplicable: boolean;
  paymentModes?: string[];
}

export interface OrderSummary {
  orderId: string;
  restaurant: string;
  total: number;
  status: string;
  timestamp: string;
}

export interface OrderDetails extends OrderSummary {
  items: Array<{ name: string; quantity: number; price: number }>;
  deliveryAddress: string;
  paymentMethod: string;
  eta?: number;
}

export interface PaymentOption {
  name: string;
  type: 'UPI' | 'QR' | 'Cash';
  intentApp?: string;
}

/**
 * Parse the get_payment_options response into structured options.
 * Handles the structured JSON shape (platforms.mobile/desktop, cod, allMethods)
 * and the markdown text shape, e.g.:
 *   - 📱 **Google Pay** _(`gpay://upi/`)_
 *   - 💻 **Pay with QR** (scan QR)
 *   - 💵 **Pay on delivery**
 * For UPI apps, intentApp holds the app id that must be echoed byte-for-byte
 * into place_food_order's intentApp argument.
 */
export function parsePaymentOptions(result: unknown): PaymentOption[] {
  const options: PaymentOption[] = [];
  const push = (name: string, type: PaymentOption['type'], intentApp?: string) => {
    if (!name || options.some(o => o.name === name)) return;
    options.push(intentApp ? { name, type, intentApp } : { name, type });
  };
  const classify = (name: string): PaymentOption['type'] => {
    const lower = name.toLowerCase();
    if (lower.includes('qr')) return 'QR';
    if (lower.includes('cash') || lower.includes('delivery') || lower.includes('cod')) return 'Cash';
    return 'UPI';
  };

  // Structured JSON shape per the tool schema
  if (result && typeof result === 'object') {
    const r = result as any;
    const mobileMethods = r.platforms?.mobile?.methods;
    if (Array.isArray(mobileMethods)) {
      for (const m of mobileMethods) push(m.name || m.id, 'UPI', m.id);
    }
    const desktopMethods = r.platforms?.desktop?.methods;
    if (Array.isArray(desktopMethods)) {
      for (const m of desktopMethods) push(m.name || 'Pay with QR', 'QR');
    }
    if (r.cod) push(r.cod.name || 'Cash on Delivery', 'Cash');
    if (options.length === 0 && Array.isArray(r.allMethods)) {
      for (const m of r.allMethods) {
        const name = typeof m === 'string' ? m : (m.name || m.id || '');
        const type = classify(name);
        push(name, type, type === 'UPI' && typeof m === 'object' ? m.id : undefined);
      }
    }
    if (options.length > 0) return options;
  }

  const text = typeof result === 'string' ? result : JSON.stringify(result ?? '');

  // Markdown bullet shape
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('-')) continue;
    const nameMatch = trimmed.match(/\*\*([^*]+)\*\*/);
    if (!nameMatch) continue;
    const name = nameMatch[1].trim();
    let type = classify(name);
    if (type === 'UPI' && trimmed.toLowerCase().includes('scan qr')) type = 'QR';
    const idMatch = trimmed.match(/`([^`]+)`/);
    push(name, type, type === 'UPI' && idMatch ? idMatch[1].trim() : undefined);
  }
  if (options.length > 0) return options;

  // Legacy comma-separated fallback ("Payment methods: UPI, Cash on Delivery")
  const methodsMatch = text.match(/(?:payment\s*(?:methods?|options?)|available\s*(?:methods?|options?))\s*:?\s*(.+?)(?:\n|$)/i);
  if (methodsMatch) {
    for (const name of methodsMatch[1].split(/,\s*/).map(s => s.trim()).filter(Boolean)) {
      push(name, classify(name));
    }
  }
  return options;
}

export interface TrackingInfo {
  orderId: string;
  status: string;
  eta: number;
  currentStep: string;
  riderName?: string;
  riderPhone?: string;
  steps: Array<{ name: string; completed: boolean; time?: string }>;
}

// ─── OAuth 2.1 + PKCE Token Store ─────────────────────────────────────────────

import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

const MCP_BASE = 'https://mcp.swiggy.com';
const TOKEN_FILE = path.join(__dirname, '../.swiggy-token.json');

interface OAuthToken {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number; // epoch ms
  tokenType: string;
}

interface DCRResponse {
  client_id: string;
  client_secret?: string;
  redirect_uris: string[];
}

export class OAuthManager {
  private token: OAuthToken | null = null;
  private clientId: string | null = null;
  private clientSecret: string | null = null;
  private codeVerifier: string | null = null;
  private state: string | null = null;
  private _redirectUri: string;

  constructor() {
    // Default redirect URI points to our own backend callback route
    // DCR (Dynamic Client Registration) registers this URI with Swiggy automatically
    const port = process.env.PORT || 3001;
    this._redirectUri = process.env.SWIGGY_MCP_REDIRECT_URI
      || `http://localhost:${port}/api/auth/callback`;

    // Try to load persisted token from disk
    this.loadTokenFromDisk();
  }

  get redirectUri(): string {
    return this._redirectUri;
  }

  /** Persist token to disk so it survives restarts (5-day token) */
  private saveTokenToDisk(): void {
    try {
      const data = {
        token: this.token,
        clientId: this.clientId,
        clientSecret: this.clientSecret,
      };
      fs.writeFileSync(TOKEN_FILE, JSON.stringify(data, null, 2));
      console.log('[OAuth] Token persisted to disk.');
    } catch (err: any) {
      console.warn('[OAuth] Failed to persist token:', err.message);
    }
  }

  /** Load persisted token from disk */
  private loadTokenFromDisk(): void {
    try {
      if (fs.existsSync(TOKEN_FILE)) {
        const raw = fs.readFileSync(TOKEN_FILE, 'utf-8');
        const data = JSON.parse(raw);
        if (data.token && data.token.expiresAt > Date.now()) {
          this.token = data.token;
          this.clientId = data.clientId || null;
          this.clientSecret = data.clientSecret || null;
          console.log('[OAuth] Loaded valid token from disk (expires in',
            Math.round((this.token!.expiresAt - Date.now()) / 3600_000), 'hours).');
        } else if (data.token) {
          console.log('[OAuth] Persisted token has expired, will need re-auth.');
          this.clientId = data.clientId || null;
          this.clientSecret = data.clientSecret || null;
        }
      }
    } catch (err: any) {
      console.warn('[OAuth] Failed to load token from disk:', err.message);
    }
  }

  /** Step 0: Dynamic Client Registration (RFC 7591) */
  async registerClient(): Promise<void> {
    if (this.clientId) {
      console.log('[OAuth] Client already registered:', this.clientId);
      return;
    }

    console.log('[OAuth] Performing Dynamic Client Registration...');
    const res = await fetch(`${MCP_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'MealOS AI Agent',
        redirect_uris: [this._redirectUri],
        grant_types: ['authorization_code'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none', // Public client (PKCE)
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`DCR failed: ${res.status} — ${text}`);
    }

    const data = await res.json() as DCRResponse;
    this.clientId = data.client_id;
    this.clientSecret = data.client_secret || null;
    console.log('[OAuth] Client registered successfully. client_id:', this.clientId);
  }

  /** Generate PKCE code verifier + challenge */
  private generatePKCE(): { verifier: string; challenge: string } {
    const verifier = crypto.randomBytes(32).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    return { verifier, challenge };
  }

  /** Step 1: Build the authorization URL the user must visit in their browser */
  async getAuthorizationUrl(): Promise<string> {
    // Ensure we have a registered client
    await this.registerClient();

    const { verifier, challenge } = this.generatePKCE();
    this.codeVerifier = verifier;
    this.state = crypto.randomBytes(16).toString('base64url');

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: this.clientId!,
      redirect_uri: this._redirectUri,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state: this.state,
      scope: 'mcp:tools',
    });

    return `${MCP_BASE}/auth/authorize?${params.toString()}`;
  }

  /** Step 2: Exchange authorization code for tokens (Swiggy uses JSON body) */
  async exchangeCode(code: string, receivedState?: string): Promise<void> {
    // Validate state if provided
    if (receivedState && this.state && receivedState !== this.state) {
      throw new Error('OAuth state mismatch — possible CSRF attack');
    }

    const body = {
      grant_type: 'authorization_code',
      code,
      code_verifier: this.codeVerifier || '',
      redirect_uri: this._redirectUri,
      client_id: this.clientId || '',
    };

    const res = await fetch(`${MCP_BASE}/auth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`OAuth token exchange failed: ${res.status} — ${text}`);
    }

    const data = await res.json() as any;
    this.token = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + (data.expires_in || 432000) * 1000, // default 5 days
      tokenType: data.token_type || 'Bearer',
    };

    // Persist to disk
    this.saveTokenToDisk();
    console.log('[OAuth] Token acquired! Expires in', data.expires_in, 'seconds.');
  }

  /** Refresh the access token — Swiggy doesn't issue refresh tokens currently, so on 401 we re-auth */
  async refresh(): Promise<void> {
    // Swiggy v1 doesn't support refresh_token, so clear and require re-auth
    console.warn('[OAuth] Token expired or revoked. Re-authentication required.');
    this.token = null;
    try { fs.unlinkSync(TOKEN_FILE); } catch (_) {}
    throw new Error('Token expired — re-authentication required. Please log in again.');
  }

  /** Get a valid access token */
  async getAccessToken(): Promise<string> {
    if (!this.token) {
      throw new Error('Not authenticated — please complete the Swiggy login flow first');
    }

    // Check expiry (with 5 minute buffer)
    if (Date.now() > this.token.expiresAt - 300_000) {
      await this.refresh();
    }

    return this.token.accessToken;
  }

  /** Set token directly (e.g. from env for testing) */
  setToken(accessToken: string, refreshToken?: string, expiresInSec: number = 432000) {
    this.token = {
      accessToken,
      refreshToken,
      expiresAt: Date.now() + expiresInSec * 1000,
      tokenType: 'Bearer',
    };
    this.saveTokenToDisk();
  }

  /** Logout — revoke session and clear local token */
  async logout(): Promise<void> {
    if (this.token) {
      try {
        await fetch(`${MCP_BASE}/auth/logout`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${this.token.accessToken}`,
            'Content-Type': 'application/json',
          },
        });
      } catch (_) {}
    }
    this.token = null;
    try { fs.unlinkSync(TOKEN_FILE); } catch (_) {}
    console.log('[OAuth] Logged out and token cleared.');
  }

  get isAuthenticated(): boolean {
    return this.token !== null && Date.now() < this.token.expiresAt;
  }

  get hasCredentials(): boolean {
    return !!this.clientId;
  }

  get tokenExpiresIn(): number {
    if (!this.token) return 0;
    return Math.max(0, Math.round((this.token.expiresAt - Date.now()) / 1000));
  }
}

// ─── MCP Client Wrapper ──────────────────────────────────────────────────────

export class SwiggyMCPClient {
  private client: Client | null = null;
  private transport: StreamableHTTPClientTransport | null = null;
  private oauth: OAuthManager;
  private _connected: boolean = false;
  private _useMCP: boolean;
  private onToolCall: ToolCallLogger | null = null;
  private mcpServerUrl: string;
  /** structuredContent from the most recent tool call (if the server sent one) */
  public lastStructuredContent: Record<string, unknown> | null = null;

  constructor(useMCP: boolean = true, domain: 'food' | 'im' = 'food') {
    this._useMCP = useMCP;
    this.mcpServerUrl = domain === 'im' ? 'https://mcp.swiggy.com/im' : 'https://mcp.swiggy.com/food';
    this.oauth = new OAuthManager();

    // Auto-set token from env if available
    const envToken = process.env.SWIGGY_MCP_ACCESS_TOKEN;
    if (envToken) {
      this.oauth.setToken(envToken, process.env.SWIGGY_MCP_REFRESH_TOKEN);
    }
  }

  get useMCP(): boolean {
    return this._useMCP;
  }

  get connected(): boolean {
    return this._connected;
  }

  get mode(): 'mcp' | 'rest' {
    return this._useMCP ? 'mcp' : 'rest';
  }

  /** Register a logger that receives every tool_call / tool_result event */
  setToolCallLogger(logger: ToolCallLogger) {
    this.onToolCall = logger;
  }

  /** Connect to the MCP server via Streamable HTTP */
  async connect(): Promise<void> {
    if (!this._useMCP) {
      console.log('[MCP] Running in REST fallback mode — MCP connection skipped.');
      return;
    }

    try {
      const url = new URL(this.mcpServerUrl);

      // Build headers with OAuth token if available
      const headers: Record<string, string> = {};
      if (this.oauth.isAuthenticated) {
        const token = await this.oauth.getAccessToken();
        headers['Authorization'] = `Bearer ${token}`;
      }

      this.transport = new StreamableHTTPClientTransport(url, {
        requestInit: { headers },
      });

      this.client = new Client({
        name: 'MealOS',
        version: '1.0.0',
      });

      await this.client.connect(this.transport);
      this._connected = true;
      console.log('[MCP] Connected to Swiggy Food MCP server.');

      // List available tools on connection
      try {
        const tools = await this.client.listTools();
        console.log('[MCP] Available tools:', tools.tools.map(t => t.name).join(', '));
      } catch (e: any) {
        console.warn('[MCP] Could not list tools:', e.message);
      }
    } catch (err: any) {
      console.error(`[MCP] Connection failed: ${err.message}`);
      this._connected = false;
      // Don't throw — fall back to REST mode
      this._useMCP = false;
      console.log('[MCP] Falling back to REST API mode.');
    }
  }

  /** List all available tools on the MCP server */
  async listTools(): Promise<Array<{ name: string; description?: string; inputSchema?: any }>> {
    if (!this.client || !this._connected) return [];
    try {
      const result = await this.client.listTools();
      return result.tools;
    } catch {
      return [];
    }
  }

  /** Disconnect from the MCP server */
  async disconnect(): Promise<void> {
    if (this.transport) {
      try {
        await this.transport.close();
      } catch (_) {}
      this.transport = null;
    }
    this.client = null;
    this._connected = false;
  }

  // ─── Core Tool Call Wrapper ───────────────────────────────────────────────

  /**
   * Execute a tool call on the MCP server with logging + timing.
   * On 401, attempts one token refresh + retry.
   */
  private async callTool<T = unknown>(
    toolName: string,
    params: Record<string, unknown> = {}
  ): Promise<T> {
    if (!this.client || !this._connected) {
      throw new Error(`MCP client not connected — cannot call ${toolName}`);
    }

    // Emit "calling" event
    this.onToolCall?.({
      tool: toolName,
      status: 'calling',
      params,
    });

    const start = Date.now();

    try {
      const result = await this.client.callTool({
        name: toolName,
        arguments: params,
      });

      const durationMs = Date.now() - start;

      // Capture structuredContent (MCP spec) — carries machine-readable fields
      // like orderId/paasId that are not in the human-readable text blocks.
      const sc = (result as any).structuredContent;
      this.lastStructuredContent = sc && typeof sc === 'object' ? sc : null;
      if (this.lastStructuredContent) {
        console.log(`[MCP] ${toolName} structuredContent:`, JSON.stringify(this.lastStructuredContent).substring(0, 600));
      }

      // MCP SDK returns { content: [{ type, text }] } — extract the data
      let data: T | undefined = undefined;
      let fullText = '';
      const content = result.content as Array<{ type: string; text?: string }>;
      if (content && content.length > 0) {
        for (const block of content) {
          if (!block.text) continue;
          fullText += block.text + '\n';
          
          // Try to extract JSON from this block (it might be prefixed with "Data:\n")
          let jsonStr = block.text;
          if (jsonStr.startsWith('Data:\n')) {
            jsonStr = jsonStr.replace('Data:\n', '');
          }
          try {
            const parsed = JSON.parse(jsonStr);
            if (typeof parsed === 'object' && parsed !== null) {
               data = parsed as T;
            }
          } catch {
            // Ignore parse errors, continue to next block
          }
        }
      }
      
      if (data === undefined) {
         data = fullText.trim() as unknown as T;
      }
      if (data === undefined) {
         data = result as unknown as T;
      }

      this.onToolCall?.({
        tool: toolName,
        status: 'success',
        data,
        durationMs,
      });

      return data;
    } catch (err: any) {
      const durationMs = Date.now() - start;

      // On 401, try refreshing the token once
      if (err.message?.includes('401') || err.message?.includes('Unauthorized')) {
        try {
          console.log(`[MCP] 401 on ${toolName} — refreshing token...`);
          await this.oauth.refresh();

          // Reconnect with new token
          await this.disconnect();
          await this.connect();

          // Retry the call
          return this.callTool<T>(toolName, params);
        } catch (refreshErr: any) {
          this.onToolCall?.({
            tool: toolName,
            status: 'error',
            error: `Auth refresh failed: ${refreshErr.message}`,
            durationMs,
          });
          throw refreshErr;
        }
      }

      this.onToolCall?.({
        tool: toolName,
        status: 'error',
        error: err.message,
        durationMs,
      });

      throw err;
    }
  }

  // ─── Typed Tool Functions ─────────────────────────────────────────────────

  /** Get all saved delivery addresses */
  async getAddresses(): Promise<Address[]> {
    const result = await this.callTool<any>('get_addresses');
    console.log('[MCP] get_addresses raw result type:', typeof result);

    // If it's already structured JSON, use it directly
    if (Array.isArray(result)) return result;
    if (result?.addresses && Array.isArray(result.addresses)) return result.addresses;
    if (result?.data?.addresses && Array.isArray(result.data.addresses)) return result.data.addresses;

    // Swiggy MCP returns human-readable text — parse it
    // Format: "1. [Label] Name: Full Address (ID: abc123)"
    if (typeof result === 'string') {
      const addresses: Address[] = [];
      const matches = result.matchAll(/\d+\.\s*\[([^\]]+)\]\s*(?:([^:\n]+?)\s*:\s*|:\s*)?([\s\S]+?)\s*\(ID:\s*([^)]+)\)/g);
      
      for (const match of matches) {
        const name = match[2] ? match[2].trim() : '';
        const addressText = match[3].replace(/\s+/g, ' ').trim();
        addresses.push({
          id: match[4].trim(),
          annotation: match[1].trim(),
          address: name ? `${name}, ${addressText}` : addressText,
        });
      }
      console.log('[MCP] Parsed', addresses.length, 'addresses from text response');
      return addresses;
    }

    console.warn('[MCP] Unexpected get_addresses response shape:', typeof result);
    return [];
  }

  /** Search restaurants near an address */
  async searchRestaurants(addressId: string, query: string): Promise<Restaurant[]> {
    const result = await this.callTool<any>('search_restaurants', {
      addressId: addressId,
      query,
    });
    console.log('[MCP] search_restaurants raw result type:', typeof result);
    console.log('[MCP] RAW RESULT:\n', result);

    if (Array.isArray(result)) return result;
    if (result?.restaurants && Array.isArray(result.restaurants)) return result.restaurants;

    // Parse text response
    if (typeof result === 'string') {
      const restaurants: Restaurant[] = [];
      // Swiggy format: "1. Third Wave Coffee — Beverages, Bakery | 4.4★ | 28 min | ₹400 for two (ID: 69903)"
      const rawLines = result.split('\n');
      const lines: string[] = [];
      for (const rawLine of rawLines) {
        if (/^\d+\./.test(rawLine)) {
          lines.push(rawLine);
        } else if (lines.length > 0 && rawLine.trim() !== '') {
          // Merge with previous line (Swiggy sometimes splits long names across lines)
          lines[lines.length - 1] += ' ' + rawLine.trim();
        }
      }

      for (const line of lines) {
        // Match the Swiggy format with em-dash separating name from cuisines
        const swiggyMatch = line.match(
          /^\d+\.\s*(.+?)\s*[—–-]\s*(.+?)\s*\|\s*([\d.]+)★\s*\|\s*(\d+)\s*min\s*\|\s*₹([\d,]+)\s*for two\s*\(ID:\s*([^)]+)\)/
        );
        if (swiggyMatch) {
          const rawName = swiggyMatch[1].trim().replace(/\s*\(Ad\)\s*$/i, '');
          restaurants.push({
            id: swiggyMatch[6].trim(),
            name: rawName,
            rating: parseFloat(swiggyMatch[3]),
            deliveryTime: parseInt(swiggyMatch[4]),
            costForTwo: parseInt(swiggyMatch[5].replace(',', '')),
            cuisines: swiggyMatch[2].split(',').map(c => c.trim()),
            isOpen: !line.toLowerCase().includes('closed'),
          });
          continue;
        }

        // Simpler fallback: just get name and ID
        const simple = line.match(/^\d+\.\s*(.+?)\s*\(ID:\s*([^)]+)\)/);
        if (simple) {
          const rawName = simple[1].replace(/\s*[—–-].*/, '').replace(/\s*\(Ad\)\s*$/i, '').trim();
          const ratingMatch = line.match(/([\d.]+)★/);
          const timeMatch = line.match(/(\d+)\s*min/i);
          const priceMatch = line.match(/₹([\d,]+)\s*for two/);
          const cuisineMatch = line.match(/[—–-]\s*(.+?)\s*\|/);
          restaurants.push({
            id: simple[2].trim(),
            name: rawName,
            rating: ratingMatch ? parseFloat(ratingMatch[1]) : 4.0,
            deliveryTime: timeMatch ? parseInt(timeMatch[1]) : 30,
            costForTwo: priceMatch ? parseInt(priceMatch[1].replace(',', '')) : 0,
            cuisines: cuisineMatch ? cuisineMatch[1].split(',').map(c => c.trim()) : [],
            isOpen: !line.toLowerCase().includes('closed'),
          });
        }
      }
      console.log('[MCP] Parsed', restaurants.length, 'restaurants from text response');
      return restaurants;
    }

    return [];
  }

  /** Get full menu for a restaurant */
  async getRestaurantMenu(restaurantId: string, addressId: string, page?: number): Promise<any> {
    const result = await this.callTool<any>('get_restaurant_menu', { 
      restaurantId, 
      addressId,
      ...(page ? { page } : {})
    });
    console.log('[MCP] get_restaurant_menu raw result type:', typeof result);
    return result;
  }

  /** Search across menus for a specific dish — this is the primary item-finding tool */
  async searchMenu(query: string, addressId: string, restaurantId?: string): Promise<any> {
    const params: Record<string, unknown> = { addressId, query };
    if (restaurantId) params.restaurantIdOfAddedItem = restaurantId;
    const result = await this.callTool<any>('search_menu', params);
    console.log('[MCP] search_menu raw result type:', typeof result);
    console.log('[MCP] search_menu RAW RESULT:\n', typeof result === 'string' ? result.substring(0, 2000) : JSON.stringify(result).substring(0, 2000));
    return result;
  }

  /** Add/update items in food cart */
  async updateFoodCart(
    restaurantId: string,
    cartItems: Array<{ menu_item_id: string | number; quantity: number; variants?: any[]; variantsV2?: any[]; addons?: any[] }>,
    addressId: string,
    restaurantName?: string
  ): Promise<any> {
    const result = await this.callTool<any>('update_food_cart', {
      restaurantId,
      cartItems,
      addressId,
      ...(restaurantName ? { restaurantName } : {}),
    });
    console.log('[MCP] update_food_cart raw result type:', typeof result);
    return result;
  }

  /** Get current cart contents */
  async getFoodCart(addressId?: string, restaurantName?: string): Promise<any> {
    const params: Record<string, unknown> = {};
    if (addressId) params.addressId = addressId;
    if (restaurantName) params.restaurantName = restaurantName;
    return this.callTool<any>('get_food_cart', params);
  }

  /** Clear the food cart */
  async flushFoodCart(): Promise<any> {
    return this.callTool('flush_food_cart');
  }

  /** Fetch available coupons */
  async fetchFoodCoupons(restaurantId: string, addressId: string): Promise<any> {
    return this.callTool<any>('fetch_food_coupons', { restaurantId, addressId });
  }

  /** Apply a coupon code */
  async applyFoodCoupon(couponCode: string, addressId: string): Promise<any> {
    return this.callTool<any>('apply_food_coupon', { couponCode, addressId });
  }

  /**
   * Place a food order.
   * Per the get_payment_options contract:
   *   - mobile UPI app  → paymentMethod="UPI" + intentApp=<picked app id, byte-for-byte>
   *   - desktop scan-QR → paymentMethod="UPI" + generateUPIQR=true
   *   - cash            → paymentMethod="Cash"
   */
  async placeFoodOrder(addressId: string, paymentMethod?: string, intentApp?: string, generateUPIQR?: boolean, vpa?: string): Promise<any> {
    const params: Record<string, unknown> = { addressId };
    if (intentApp || generateUPIQR) {
      // Any intent-app or QR selection is a UPI payment regardless of display name
      // (e.g. "Google Pay", "PhonePe UPI", "Pay with QR")
      params.paymentMethod = 'UPI';
    } else if (paymentMethod) {
      let normalized = paymentMethod.trim();
      const lower = normalized.toLowerCase();
      if (lower.includes('cash') || lower.includes('cod') || lower.includes('delivery')) {
        normalized = 'Cash';
      } else if (lower.includes('upi') || lower.includes('qr')) {
        normalized = 'UPI';
      }
      params.paymentMethod = normalized;
    }
    if (intentApp) params.intentApp = intentApp;
    if (generateUPIQR) params.generateUPIQR = true;
    if (vpa) params.vpa = vpa;
    console.log(`[MCP] Calling tool place_food_order with params:`, JSON.stringify(params));
    return this.callTool<any>('place_food_order', params);
  }

  /** Get available payment options for the current cart */
  async getPaymentOptions(addressId?: string): Promise<any> {
    const params: Record<string, unknown> = {};
    if (addressId) params.addressId = addressId;
    return this.callTool<any>('get_payment_options', params);
  }

  /** Check status of an in-flight UPI payment */
  async checkPaymentStatus(paasId: string, orderId?: string, addressId?: string, cartId?: string, lat?: number, lng?: number): Promise<any> {
    const params: Record<string, unknown> = {};
    if (paasId) params.paasId = paasId;
    if (orderId) params.orderId = orderId;
    if (addressId) params.addressId = addressId;
    if (cartId) params.cartId = cartId;
    if (lat !== undefined) params.lat = lat;
    if (lng !== undefined) params.lng = lng;
    return this.callTool<any>('check_payment_status', params);
  }

  /** Confirm/finalize a placed order (required for UPI flow) */
  async confirmOrder(orderId: string, addressId?: string, lat?: number, lng?: number, cartId?: string, paasId?: string): Promise<any> {
    const params: Record<string, unknown> = { orderId };
    if (addressId) params.addressId = addressId;
    if (lat !== undefined) params.lat = lat;
    if (lng !== undefined) params.lng = lng;
    if (cartId) params.cartId = cartId;
    if (paasId) params.paasId = paasId;
    return this.callTool<any>('confirm_order', params);
  }

  /** Track an active order */
  async trackFoodOrder(orderId?: string): Promise<any> {
    const params: Record<string, unknown> = {};
    if (orderId) params.orderId = orderId;
    return this.callTool<any>('track_food_order', params);
  }

  /** Get order history */
  async getFoodOrders(): Promise<OrderSummary[]> {
    const result = await this.callTool<{ orders: OrderSummary[] }>('get_food_orders');
    return result.orders || [];
  }

  /** Get details for a specific order */
  async getFoodOrderDetails(orderId: string): Promise<OrderDetails> {
    return this.callTool<OrderDetails>('get_food_order_details', { orderId });
  }

  // ─── Instamart Methods ────────────────────────────────────────────────────

  async searchProducts(query: string, addressId?: string): Promise<any> {
    const params: Record<string, unknown> = { query };
    if (addressId) params.addressId = addressId;
    return this.callTool<any>('search_products', params);
  }

  async updateInstamartCart(items: any[], addressId?: string): Promise<any> {
    const formattedItems = items.map(item => ({
      spinId: item.spinId || item.itemId || item.id,
      quantity: item.quantity
    }));
    const params: Record<string, unknown> = { items: formattedItems };
    if (addressId) params.selectedAddressId = addressId;
    return this.callTool<any>('update_cart', params);
  }

  async getInstamartCart(addressId?: string): Promise<any> {
    const params: Record<string, unknown> = {};
    if (addressId) params.addressId = addressId;
    return this.callTool<any>('get_cart', params);
  }

  async clearInstamartCart(): Promise<any> {
    return this.callTool('clear_cart');
  }

  async checkoutInstamart(addressId: string, paymentMethod?: string): Promise<any> {
    const params: Record<string, unknown> = { addressId };
    if (paymentMethod) params.paymentMethod = paymentMethod;
    return this.callTool<any>('checkout', params);
  }

  async trackInstamartOrder(orderId?: string): Promise<any> {
    const params: Record<string, unknown> = {};
    if (orderId) params.orderId = orderId;
    return this.callTool<any>('track_order', params);
  }

  async getInstamartOrderDetails(orderId: string): Promise<any> {
    return this.callTool<any>('get_order_details', { orderId });
  }

  async getInstamartOrders(): Promise<any> {
    return this.callTool<any>('get_orders');
  }

  // ─── Common Methods ───────────────────────────────────────────────────────

  /** Report an error to MCP server for diagnostics */
  async reportError(error: string, context?: Record<string, unknown>): Promise<void> {
    await this.callTool('report_error', { error, context });
  }

  // ─── OAuth helpers exposed to routes ──────────────────────────────────────

  get oauthManager(): OAuthManager {
    return this.oauth;
  }
}
