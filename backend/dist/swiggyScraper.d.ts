export interface ScrapedRestaurant {
    restaurant: string;
    restaurantId: string;
    rating: number;
    deliveryTime: number;
    orderUrl: string;
    menu: {
        item: string;
        itemId: string;
        price: number;
        healthy: boolean;
    }[];
}
export declare class SwiggyScraper {
    private cookie;
    private lat;
    private lng;
    logs: string[];
    private log;
    init(cookieString: string): Promise<void>;
    close(): Promise<void>;
    private swiggyFetch;
    searchRestaurants(keyword: string): Promise<ScrapedRestaurant[]>;
    getMenuAndSelect(restaurantId: string, restaurantName: string, itemQuery: string): Promise<{
        itemName: any;
        itemId: any;
        price: number;
        healthy: any;
    }>;
    executeOrder(): Promise<void>;
}
//# sourceMappingURL=swiggyScraper.d.ts.map