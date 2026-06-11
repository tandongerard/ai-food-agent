"use strict";
// mcpClient.ts — Typed MCP client wrapper for Swiggy Food MCP server
// Supports:
//   - Streamable HTTP transport to https://mcp.swiggy.com/food
//   - OAuth 2.1 + PKCE authentication (token store + auto-refresh on 401)
//   - useMCP flag: when false, falls back to SwiggyScraper REST API
//   - Timing/logging for every tool call (consumed by SSE pipeline in index.ts)
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.SwiggyMCPClient = exports.OAuthManager = void 0;
const index_js_1 = require("@modelcontextprotocol/sdk/client/index.js");
const streamableHttp_js_1 = require("@modelcontextprotocol/sdk/client/streamableHttp.js");
// ─── OAuth 2.1 + PKCE Token Store ─────────────────────────────────────────────
const crypto = __importStar(require("crypto"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const MCP_BASE = 'https://mcp.swiggy.com';
const TOKEN_FILE = path.join(__dirname, '../.swiggy-token.json');
class OAuthManager {
    token = null;
    clientId = null;
    clientSecret = null;
    codeVerifier = null;
    state = null;
    _redirectUri;
    constructor() {
        // Default redirect URI points to our own backend callback route
        // DCR (Dynamic Client Registration) registers this URI with Swiggy automatically
        const port = process.env.PORT || 3001;
        this._redirectUri = process.env.SWIGGY_MCP_REDIRECT_URI
            || `http://localhost:${port}/api/auth/callback`;
        // Try to load persisted token from disk
        this.loadTokenFromDisk();
    }
    get redirectUri() {
        return this._redirectUri;
    }
    /** Persist token to disk so it survives restarts (5-day token) */
    saveTokenToDisk() {
        try {
            const data = {
                token: this.token,
                clientId: this.clientId,
                clientSecret: this.clientSecret,
            };
            fs.writeFileSync(TOKEN_FILE, JSON.stringify(data, null, 2));
            console.log('[OAuth] Token persisted to disk.');
        }
        catch (err) {
            console.warn('[OAuth] Failed to persist token:', err.message);
        }
    }
    /** Load persisted token from disk */
    loadTokenFromDisk() {
        try {
            if (fs.existsSync(TOKEN_FILE)) {
                const raw = fs.readFileSync(TOKEN_FILE, 'utf-8');
                const data = JSON.parse(raw);
                if (data.token && data.token.expiresAt > Date.now()) {
                    this.token = data.token;
                    this.clientId = data.clientId || null;
                    this.clientSecret = data.clientSecret || null;
                    console.log('[OAuth] Loaded valid token from disk (expires in', Math.round((this.token.expiresAt - Date.now()) / 3600_000), 'hours).');
                }
                else if (data.token) {
                    console.log('[OAuth] Persisted token has expired, will need re-auth.');
                    this.clientId = data.clientId || null;
                    this.clientSecret = data.clientSecret || null;
                }
            }
        }
        catch (err) {
            console.warn('[OAuth] Failed to load token from disk:', err.message);
        }
    }
    /** Step 0: Dynamic Client Registration (RFC 7591) */
    async registerClient() {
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
        const data = await res.json();
        this.clientId = data.client_id;
        this.clientSecret = data.client_secret || null;
        console.log('[OAuth] Client registered successfully. client_id:', this.clientId);
    }
    /** Generate PKCE code verifier + challenge */
    generatePKCE() {
        const verifier = crypto.randomBytes(32).toString('base64url');
        const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
        return { verifier, challenge };
    }
    /** Step 1: Build the authorization URL the user must visit in their browser */
    async getAuthorizationUrl() {
        // Ensure we have a registered client
        await this.registerClient();
        const { verifier, challenge } = this.generatePKCE();
        this.codeVerifier = verifier;
        this.state = crypto.randomBytes(16).toString('base64url');
        const params = new URLSearchParams({
            response_type: 'code',
            client_id: this.clientId,
            redirect_uri: this._redirectUri,
            code_challenge: challenge,
            code_challenge_method: 'S256',
            state: this.state,
            scope: 'mcp:tools',
        });
        return `${MCP_BASE}/auth/authorize?${params.toString()}`;
    }
    /** Step 2: Exchange authorization code for tokens (Swiggy uses JSON body) */
    async exchangeCode(code, receivedState) {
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
        const data = await res.json();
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
    async refresh() {
        // Swiggy v1 doesn't support refresh_token, so clear and require re-auth
        console.warn('[OAuth] Token expired or revoked. Re-authentication required.');
        this.token = null;
        try {
            fs.unlinkSync(TOKEN_FILE);
        }
        catch (_) { }
        throw new Error('Token expired — re-authentication required. Please log in again.');
    }
    /** Get a valid access token */
    async getAccessToken() {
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
    setToken(accessToken, refreshToken, expiresInSec = 432000) {
        this.token = {
            accessToken,
            refreshToken,
            expiresAt: Date.now() + expiresInSec * 1000,
            tokenType: 'Bearer',
        };
        this.saveTokenToDisk();
    }
    /** Logout — revoke session and clear local token */
    async logout() {
        if (this.token) {
            try {
                await fetch(`${MCP_BASE}/auth/logout`, {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${this.token.accessToken}`,
                        'Content-Type': 'application/json',
                    },
                });
            }
            catch (_) { }
        }
        this.token = null;
        try {
            fs.unlinkSync(TOKEN_FILE);
        }
        catch (_) { }
        console.log('[OAuth] Logged out and token cleared.');
    }
    get isAuthenticated() {
        return this.token !== null && Date.now() < this.token.expiresAt;
    }
    get hasCredentials() {
        return !!this.clientId;
    }
    get tokenExpiresIn() {
        if (!this.token)
            return 0;
        return Math.max(0, Math.round((this.token.expiresAt - Date.now()) / 1000));
    }
}
exports.OAuthManager = OAuthManager;
// ─── MCP Client Wrapper ──────────────────────────────────────────────────────
class SwiggyMCPClient {
    client = null;
    transport = null;
    oauth;
    _connected = false;
    _useMCP;
    onToolCall = null;
    mcpServerUrl;
    constructor(useMCP = true, domain = 'food') {
        this._useMCP = useMCP;
        this.mcpServerUrl = domain === 'im' ? 'https://mcp.swiggy.com/im' : 'https://mcp.swiggy.com/food';
        this.oauth = new OAuthManager();
        // Auto-set token from env if available
        const envToken = process.env.SWIGGY_MCP_ACCESS_TOKEN;
        if (envToken) {
            this.oauth.setToken(envToken, process.env.SWIGGY_MCP_REFRESH_TOKEN);
        }
    }
    get useMCP() {
        return this._useMCP;
    }
    get connected() {
        return this._connected;
    }
    get mode() {
        return this._useMCP ? 'mcp' : 'rest';
    }
    /** Register a logger that receives every tool_call / tool_result event */
    setToolCallLogger(logger) {
        this.onToolCall = logger;
    }
    /** Connect to the MCP server via Streamable HTTP */
    async connect() {
        if (!this._useMCP) {
            console.log('[MCP] Running in REST fallback mode — MCP connection skipped.');
            return;
        }
        try {
            const url = new URL(this.mcpServerUrl);
            // Build headers with OAuth token if available
            const headers = {};
            if (this.oauth.isAuthenticated) {
                const token = await this.oauth.getAccessToken();
                headers['Authorization'] = `Bearer ${token}`;
            }
            this.transport = new streamableHttp_js_1.StreamableHTTPClientTransport(url, {
                requestInit: { headers },
            });
            this.client = new index_js_1.Client({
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
            }
            catch (e) {
                console.warn('[MCP] Could not list tools:', e.message);
            }
        }
        catch (err) {
            console.error(`[MCP] Connection failed: ${err.message}`);
            this._connected = false;
            // Don't throw — fall back to REST mode
            this._useMCP = false;
            console.log('[MCP] Falling back to REST API mode.');
        }
    }
    /** List all available tools on the MCP server */
    async listTools() {
        if (!this.client || !this._connected)
            return [];
        try {
            const result = await this.client.listTools();
            return result.tools;
        }
        catch {
            return [];
        }
    }
    /** Disconnect from the MCP server */
    async disconnect() {
        if (this.transport) {
            try {
                await this.transport.close();
            }
            catch (_) { }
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
    async callTool(toolName, params = {}) {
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
            // MCP SDK returns { content: [{ type, text }] } — extract the data
            let data;
            const content = result.content;
            if (content && content.length > 0 && content[0].text) {
                try {
                    data = JSON.parse(content[0].text);
                }
                catch {
                    data = content[0].text;
                }
            }
            else {
                data = result;
            }
            this.onToolCall?.({
                tool: toolName,
                status: 'success',
                data,
                durationMs,
            });
            return data;
        }
        catch (err) {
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
                    return this.callTool(toolName, params);
                }
                catch (refreshErr) {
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
    async getAddresses() {
        const result = await this.callTool('get_addresses');
        console.log('[MCP] get_addresses raw result type:', typeof result);
        // If it's already structured JSON, use it directly
        if (Array.isArray(result))
            return result;
        if (result?.addresses && Array.isArray(result.addresses))
            return result.addresses;
        if (result?.data?.addresses && Array.isArray(result.data.addresses))
            return result.data.addresses;
        // Swiggy MCP returns human-readable text — parse it
        // Format: "1. [Label] Name: Full Address (ID: abc123)"
        if (typeof result === 'string') {
            const addresses = [];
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
    async searchRestaurants(addressId, query) {
        const result = await this.callTool('search_restaurants', {
            addressId: addressId,
            query,
        });
        console.log('[MCP] search_restaurants raw result type:', typeof result);
        console.log('[MCP] RAW RESULT:\n', result);
        if (Array.isArray(result))
            return result;
        if (result?.restaurants && Array.isArray(result.restaurants))
            return result.restaurants;
        // Parse text response
        if (typeof result === 'string') {
            const restaurants = [];
            // Swiggy format: "1. Third Wave Coffee — Beverages, Bakery | 4.4★ | 28 min | ₹400 for two (ID: 69903)"
            const rawLines = result.split('\n');
            const lines = [];
            for (const rawLine of rawLines) {
                if (/^\d+\./.test(rawLine)) {
                    lines.push(rawLine);
                }
                else if (lines.length > 0 && rawLine.trim() !== '') {
                    // Merge with previous line (Swiggy sometimes splits long names across lines)
                    lines[lines.length - 1] += ' ' + rawLine.trim();
                }
            }
            for (const line of lines) {
                // Match the Swiggy format with em-dash separating name from cuisines
                const swiggyMatch = line.match(/^\d+\.\s*(.+?)\s*[—–-]\s*(.+?)\s*\|\s*([\d.]+)★\s*\|\s*(\d+)\s*min\s*\|\s*₹([\d,]+)\s*for two\s*\(ID:\s*([^)]+)\)/);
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
    async getRestaurantMenu(restaurantId, addressId) {
        const result = await this.callTool('get_restaurant_menu', { restaurantId, addressId });
        console.log('[MCP] get_restaurant_menu raw result type:', typeof result);
        return result;
    }
    /** Search across menus for a specific dish — this is the primary item-finding tool */
    async searchMenu(query, addressId, restaurantId) {
        const params = { addressId, query };
        if (restaurantId)
            params.restaurantIdOfAddedItem = restaurantId;
        const result = await this.callTool('search_menu', params);
        console.log('[MCP] search_menu raw result type:', typeof result);
        console.log('[MCP] search_menu RAW RESULT:\n', typeof result === 'string' ? result.substring(0, 2000) : JSON.stringify(result).substring(0, 2000));
        return result;
    }
    /** Add/update items in food cart */
    async updateFoodCart(restaurantId, cartItems, addressId, restaurantName) {
        const result = await this.callTool('update_food_cart', {
            restaurantId,
            cartItems,
            addressId,
            ...(restaurantName ? { restaurantName } : {}),
        });
        console.log('[MCP] update_food_cart raw result type:', typeof result);
        return result;
    }
    /** Get current cart contents */
    async getFoodCart(addressId, restaurantName) {
        const params = {};
        if (addressId)
            params.addressId = addressId;
        if (restaurantName)
            params.restaurantName = restaurantName;
        return this.callTool('get_food_cart', params);
    }
    /** Clear the food cart */
    async flushFoodCart() {
        return this.callTool('flush_food_cart');
    }
    /** Fetch available coupons */
    async fetchFoodCoupons(restaurantId, addressId) {
        return this.callTool('fetch_food_coupons', { restaurantId, addressId });
    }
    /** Apply a coupon code */
    async applyFoodCoupon(couponCode, addressId) {
        return this.callTool('apply_food_coupon', { couponCode, addressId });
    }
    /** Place a food order */
    async placeFoodOrder(addressId, paymentMethod) {
        const params = { addressId };
        if (paymentMethod)
            params.paymentMethod = paymentMethod;
        return this.callTool('place_food_order', params);
    }
    /** Track an active order */
    async trackFoodOrder(orderId) {
        const params = {};
        if (orderId)
            params.orderId = orderId;
        return this.callTool('track_food_order', params);
    }
    /** Get order history */
    async getFoodOrders() {
        const result = await this.callTool('get_food_orders');
        return result.orders || [];
    }
    /** Get details for a specific order */
    async getFoodOrderDetails(orderId) {
        return this.callTool('get_food_order_details', { orderId });
    }
    // ─── Instamart Methods ────────────────────────────────────────────────────
    async searchProducts(query, addressId) {
        const params = { query };
        if (addressId)
            params.addressId = addressId;
        return this.callTool('search_products', params);
    }
    async updateInstamartCart(items, addressId) {
        const params = { items };
        if (addressId)
            params.addressId = addressId;
        return this.callTool('update_cart', params);
    }
    async getInstamartCart(addressId) {
        const params = {};
        if (addressId)
            params.addressId = addressId;
        return this.callTool('get_cart', params);
    }
    async clearInstamartCart() {
        return this.callTool('clear_cart');
    }
    async checkoutInstamart(addressId, paymentMethod) {
        const params = { addressId };
        if (paymentMethod)
            params.paymentMethod = paymentMethod;
        return this.callTool('checkout', params);
    }
    async trackInstamartOrder(orderId) {
        const params = {};
        if (orderId)
            params.orderId = orderId;
        return this.callTool('track_order', params);
    }
    async getInstamartOrderDetails(orderId) {
        return this.callTool('get_order_details', { orderId });
    }
    async getInstamartOrders() {
        return this.callTool('get_orders');
    }
    // ─── Common Methods ───────────────────────────────────────────────────────
    /** Report an error to MCP server for diagnostics */
    async reportError(error, context) {
        await this.callTool('report_error', { error, context });
    }
    // ─── OAuth helpers exposed to routes ──────────────────────────────────────
    get oauthManager() {
        return this.oauth;
    }
}
exports.SwiggyMCPClient = SwiggyMCPClient;
//# sourceMappingURL=mcpClient.js.map