"use strict";
// Swiggy API-based scraper — no browser automation needed
// Uses Swiggy's internal REST APIs with session cookie authentication
Object.defineProperty(exports, "__esModule", { value: true });
exports.SwiggyScraper = void 0;
class SwiggyScraper {
    cookie = '';
    lat = '12.8995269';
    lng = '77.6406306';
    logs = [];
    log(msg) {
        console.log(msg);
        this.logs.push(msg);
    }
    async init(cookieString) {
        this.cookie = cookieString;
        // Extract lat/lng from the userLocation cookie if present
        const locMatch = cookieString.match(/userLocation=([^;]+)/);
        if (locMatch) {
            try {
                const decoded = decodeURIComponent(locMatch[1]);
                const locObj = JSON.parse(decoded);
                if (locObj.lat)
                    this.lat = locObj.lat;
                if (locObj.lng)
                    this.lng = locObj.lng;
                this.log(`[Swiggy API] Location: ${locObj.address || 'Unknown'}`);
            }
            catch (e) { }
        }
        this.log(`[Swiggy API] Initialized with coordinates: ${this.lat}, ${this.lng}`);
    }
    async close() {
        // No browser to close — API-based
    }
    async swiggyFetch(url) {
        const res = await fetch(url, {
            headers: {
                'Cookie': this.cookie,
                'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                'Accept': 'application/json',
                'Content-Type': 'application/json',
                'Referer': 'https://www.swiggy.com/',
                'Origin': 'https://www.swiggy.com',
            }
        });
        if (!res.ok) {
            throw new Error(`Swiggy API returned ${res.status}: ${res.statusText}`);
        }
        return res.json();
    }
    async searchRestaurants(keyword) {
        this.log(`[Swiggy API] Searching for "${keyword}" near ${this.lat}, ${this.lng}...`);
        const searchUrl = `https://www.swiggy.com/dapi/restaurants/search/v3?str=${encodeURIComponent(keyword)}&lat=${this.lat}&lng=${this.lng}&trackingId=undefined&submitAction=ENTER&queryUniqueId=`;
        const data = await this.swiggyFetch(searchUrl);
        const results = [];
        // Swiggy search API returns data in cards
        const cards = data?.data?.cards || [];
        for (const card of cards) {
            // Look for restaurant group cards
            const groupedCards = card?.groupedCard?.cardGroupMap?.RESTAURANT?.cards || [];
            for (const rc of groupedCards) {
                const info = rc?.card?.card?.info;
                if (!info)
                    continue;
                const name = info.name || '';
                if (!name.toLowerCase().includes(keyword.toLowerCase()))
                    continue;
                const id = info.id || '';
                const avgRating = info.avgRating || 4.0;
                const deliveryTime = info.sla?.deliveryTime || 30;
                const slug = info.slugs?.restaurant || '';
                const citySlug = info.slugs?.city || 'bangalore';
                this.log(`[Swiggy API] Found: ${name} (ID: ${id}) | Rating: ${avgRating} | ETA: ${deliveryTime} min`);
                results.push({
                    restaurant: name,
                    restaurantId: id,
                    rating: avgRating,
                    deliveryTime: deliveryTime,
                    orderUrl: `https://www.swiggy.com/${citySlug}/${slug}`,
                    menu: []
                });
            }
            // Also check direct restaurant cards
            const directInfo = card?.card?.card?.info;
            if (directInfo && directInfo.name?.toLowerCase().includes(keyword.toLowerCase())) {
                results.push({
                    restaurant: directInfo.name,
                    restaurantId: directInfo.id || '',
                    rating: directInfo.avgRating || 4.0,
                    deliveryTime: directInfo.sla?.deliveryTime || 30,
                    orderUrl: `https://www.swiggy.com/${directInfo.slugs?.city || 'bangalore'}/${directInfo.slugs?.restaurant || ''}`,
                    menu: []
                });
            }
        }
        if (results.length === 0) {
            throw new Error(`No restaurants found for "${keyword}" on Swiggy.`);
        }
        this.log(`[Swiggy API] Found ${results.length} matching restaurants.`);
        return results;
    }
    async getMenuAndSelect(restaurantId, restaurantName, itemQuery) {
        this.log(`[Swiggy API] Fetching menu for ${restaurantName} (ID: ${restaurantId})...`);
        const menuUrl = `https://www.swiggy.com/dapi/menu/pl?page-type=REGULAR_MENU&complete-menu=true&lat=${this.lat}&lng=${this.lng}&restaurantId=${restaurantId}`;
        const data = await this.swiggyFetch(menuUrl);
        // Extract menu items from the nested card structure
        const menuCards = data?.data?.cards || [];
        let foundItem = null;
        let foundPrice = 0;
        for (const card of menuCards) {
            const categories = card?.groupedCard?.cardGroupMap?.REGULAR?.cards || [];
            for (const cat of categories) {
                const itemCards = cat?.card?.card?.itemCards || [];
                // Also check nested categories
                const nestedCategories = cat?.card?.card?.categories || [];
                const allItems = [
                    ...itemCards,
                    ...nestedCategories.flatMap((nc) => nc.itemCards || [])
                ];
                for (const ic of allItems) {
                    const item = ic?.card?.info;
                    if (!item)
                        continue;
                    if (item.name?.toLowerCase().includes(itemQuery.toLowerCase())) {
                        foundItem = item;
                        foundPrice = (item.price || item.defaultPrice || 0) / 100; // Swiggy prices are in paisa
                        this.log(`[Swiggy API] Found item: ${item.name} | ₹${foundPrice} | ID: ${item.id}`);
                        break;
                    }
                }
                if (foundItem)
                    break;
            }
            if (foundItem)
                break;
        }
        if (!foundItem) {
            throw new Error(`Item '${itemQuery}' not found on menu of ${restaurantName}.`);
        }
        this.log(`[Swiggy API] Item "${foundItem.name}" selected at ₹${foundPrice}.`);
        return {
            itemName: foundItem.name,
            itemId: foundItem.id,
            price: foundPrice,
            healthy: foundItem.isVeg || false
        };
    }
    async executeOrder() {
        // For the demo, we report what WOULD happen at checkout
        // Actually hitting Swiggy's cart/order APIs requires CSRF tokens and 
        // complex request signing that changes frequently
        this.log("[Swiggy API] Checkout would require cart creation + payment gateway integration.");
        this.log("[Swiggy API] In production, this would call POST /dapi/order/create with payment details.");
        throw new Error("Swiggy checkout requires payment gateway authentication (UPI/Card). Wallet-based auto-checkout is not available on Swiggy web.");
    }
}
exports.SwiggyScraper = SwiggyScraper;
//# sourceMappingURL=swiggyScraper.js.map