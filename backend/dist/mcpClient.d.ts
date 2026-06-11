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
    items: Array<{
        name: string;
        quantity: number;
        price: number;
    }>;
    deliveryAddress: string;
    paymentMethod: string;
    eta?: number;
}
export interface TrackingInfo {
    orderId: string;
    status: string;
    eta: number;
    currentStep: string;
    riderName?: string;
    riderPhone?: string;
    steps: Array<{
        name: string;
        completed: boolean;
        time?: string;
    }>;
}
export declare class OAuthManager {
    private token;
    private clientId;
    private clientSecret;
    private codeVerifier;
    private state;
    private _redirectUri;
    constructor();
    get redirectUri(): string;
    /** Persist token to disk so it survives restarts (5-day token) */
    private saveTokenToDisk;
    /** Load persisted token from disk */
    private loadTokenFromDisk;
    /** Step 0: Dynamic Client Registration (RFC 7591) */
    registerClient(): Promise<void>;
    /** Generate PKCE code verifier + challenge */
    private generatePKCE;
    /** Step 1: Build the authorization URL the user must visit in their browser */
    getAuthorizationUrl(): Promise<string>;
    /** Step 2: Exchange authorization code for tokens (Swiggy uses JSON body) */
    exchangeCode(code: string, receivedState?: string): Promise<void>;
    /** Refresh the access token — Swiggy doesn't issue refresh tokens currently, so on 401 we re-auth */
    refresh(): Promise<void>;
    /** Get a valid access token */
    getAccessToken(): Promise<string>;
    /** Set token directly (e.g. from env for testing) */
    setToken(accessToken: string, refreshToken?: string, expiresInSec?: number): void;
    /** Logout — revoke session and clear local token */
    logout(): Promise<void>;
    get isAuthenticated(): boolean;
    get hasCredentials(): boolean;
    get tokenExpiresIn(): number;
}
export declare class SwiggyMCPClient {
    private client;
    private transport;
    private oauth;
    private _connected;
    private _useMCP;
    private onToolCall;
    private mcpServerUrl;
    constructor(useMCP?: boolean, domain?: 'food' | 'im');
    get useMCP(): boolean;
    get connected(): boolean;
    get mode(): 'mcp' | 'rest';
    /** Register a logger that receives every tool_call / tool_result event */
    setToolCallLogger(logger: ToolCallLogger): void;
    /** Connect to the MCP server via Streamable HTTP */
    connect(): Promise<void>;
    /** List all available tools on the MCP server */
    listTools(): Promise<Array<{
        name: string;
        description?: string;
        inputSchema?: any;
    }>>;
    /** Disconnect from the MCP server */
    disconnect(): Promise<void>;
    /**
     * Execute a tool call on the MCP server with logging + timing.
     * On 401, attempts one token refresh + retry.
     */
    private callTool;
    /** Get all saved delivery addresses */
    getAddresses(): Promise<Address[]>;
    /** Search restaurants near an address */
    searchRestaurants(addressId: string, query: string): Promise<Restaurant[]>;
    /** Get full menu for a restaurant */
    getRestaurantMenu(restaurantId: string, addressId: string): Promise<any>;
    /** Search across menus for a specific dish — this is the primary item-finding tool */
    searchMenu(query: string, addressId: string, restaurantId?: string): Promise<any>;
    /** Add/update items in food cart */
    updateFoodCart(restaurantId: string, cartItems: Array<{
        menu_item_id: string | number;
        quantity: number;
        variants?: any[];
        variantsV2?: any[];
        addons?: any[];
    }>, addressId: string, restaurantName?: string): Promise<any>;
    /** Get current cart contents */
    getFoodCart(addressId?: string, restaurantName?: string): Promise<any>;
    /** Clear the food cart */
    flushFoodCart(): Promise<any>;
    /** Fetch available coupons */
    fetchFoodCoupons(restaurantId: string, addressId: string): Promise<any>;
    /** Apply a coupon code */
    applyFoodCoupon(couponCode: string, addressId: string): Promise<any>;
    /** Place a food order */
    placeFoodOrder(addressId: string, paymentMethod?: string): Promise<any>;
    /** Track an active order */
    trackFoodOrder(orderId?: string): Promise<any>;
    /** Get order history */
    getFoodOrders(): Promise<OrderSummary[]>;
    /** Get details for a specific order */
    getFoodOrderDetails(orderId: string): Promise<OrderDetails>;
    searchProducts(query: string, addressId?: string): Promise<any>;
    updateInstamartCart(items: CartItem[], addressId?: string): Promise<any>;
    getInstamartCart(addressId?: string): Promise<any>;
    clearInstamartCart(): Promise<any>;
    checkoutInstamart(addressId: string, paymentMethod?: string): Promise<any>;
    trackInstamartOrder(orderId?: string): Promise<any>;
    getInstamartOrderDetails(orderId: string): Promise<any>;
    getInstamartOrders(): Promise<any>;
    /** Report an error to MCP server for diagnostics */
    reportError(error: string, context?: Record<string, unknown>): Promise<void>;
    get oauthManager(): OAuthManager;
}
//# sourceMappingURL=mcpClient.d.ts.map