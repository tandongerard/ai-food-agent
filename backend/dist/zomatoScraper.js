"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ZomatoScraper = void 0;
const playwright_1 = require("playwright");
class ZomatoScraper {
    browser = null;
    context = null;
    page = null;
    logs = [];
    log(msg) {
        console.log(msg);
        this.logs.push(msg);
    }
    async init(cookieString) {
        this.log("[Playwright] Launching Chromium (Strict Mode)...");
        this.browser = await playwright_1.chromium.launch({
            headless: false,
            args: ['--disable-http2']
        });
        this.context = await this.browser.newContext({
            userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            viewport: { width: 1280, height: 800 }
        });
        const cookies = cookieString.split(';').map(c => c.trim()).filter(c => c.length > 0);
        const playwrightCookies = cookies.map(c => {
            const [name, ...valueParts] = c.split('=');
            return {
                name: name,
                value: valueParts.join('='),
                domain: '.zomato.com',
                path: '/',
            };
        });
        await this.context.addCookies(playwrightCookies);
        this.page = await this.context.newPage();
    }
    async close() {
        if (this.browser) {
            await this.browser.close();
        }
    }
    async searchRestaurants(keyword) {
        if (!this.page)
            throw new Error("Scraper not initialized");
        this.log(`[Playwright] Navigating to Zomato Bangalore delivery page...`);
        await this.page.goto('https://www.zomato.com/bangalore/delivery', { timeout: 15000, waitUntil: 'commit' }).catch(() => { });
        await this.page.waitForTimeout(3000);
        this.log(`[Playwright] Typing "${keyword}" into search bar...`);
        const searchInput = this.page.locator('input[placeholder*="Search"]').first();
        try {
            await searchInput.waitFor({ timeout: 10000 });
            await searchInput.click();
            await searchInput.fill(keyword);
            await this.page.waitForTimeout(3000);
        }
        catch (e) {
            throw new Error(`Could not find or interact with Zomato search bar.`);
        }
        this.log("[Playwright] Waiting for search suggestions dropdown...");
        let clicked = false;
        // Strategy 1: Try clicking a suggestion in the dropdown (could be any element type)
        // Exclude the input itself by looking for elements that are NOT inputs
        const selectors = [
            'a', // links
            'p', // paragraphs
            'div[role="option"]', // ARIA option
            'li', // list items
            'div', // generic divs
        ];
        for (const sel of selectors) {
            if (clicked)
                break;
            try {
                const match = this.page.locator(sel)
                    .filter({ hasText: new RegExp(keyword, 'i') })
                    .first();
                const isVisible = await match.isVisible({ timeout: 2000 });
                if (isVisible) {
                    // Make sure it's not the search input
                    const tagName = await match.evaluate(el => el.tagName.toLowerCase());
                    if (tagName === 'input')
                        continue;
                    const text = await match.innerText();
                    this.log(`[Playwright] Found suggestion (${sel}): "${text.substring(0, 80)}". Clicking...`);
                    await match.click();
                    clicked = true;
                }
            }
            catch (e) {
                // Try next selector
            }
        }
        // Strategy 2: If no clickable suggestion found, press Enter to submit search
        if (!clicked) {
            this.log("[Playwright] No clickable suggestion found. Pressing Enter to search...");
            await searchInput.press('Enter');
            await this.page.waitForTimeout(4000);
            // Now click the first restaurant result on the search results page
            const resultLink = this.page.locator('a').filter({ hasText: new RegExp(keyword, 'i') }).first();
            try {
                await resultLink.waitFor({ timeout: 10000 });
                const resultText = await resultLink.innerText();
                this.log(`[Playwright] Found result: "${resultText.substring(0, 80)}". Clicking...`);
                await resultLink.click();
                clicked = true;
            }
            catch (e) {
                throw new Error(`Could not find "${keyword}" in search results.`);
            }
        }
        // Wait for navigation to the restaurant page
        await this.page.waitForTimeout(4000);
        // Extract the current URL — this is the restaurant page
        let currentUrl = this.page.url();
        this.log(`[Playwright] Landed on: ${currentUrl}`);
        // Force /order (delivery) if not already there
        if (currentUrl.endsWith('/info')) {
            currentUrl = currentUrl.replace('/info', '/order');
        }
        else if (!currentUrl.includes('/order')) {
            currentUrl = currentUrl.replace(/\/?$/, '/order');
        }
        // Extract restaurant name from the page
        let restaurantName = keyword;
        try {
            const h1 = await this.page.$('h1');
            if (h1)
                restaurantName = await h1.innerText();
        }
        catch (e) { }
        // Extract rating and delivery time from the page text
        const pageText = await this.page.innerText('body').catch(() => '');
        let rating = 4.0;
        const ratingMatch = pageText.match(/(\d\.\d)/);
        if (ratingMatch)
            rating = parseFloat(ratingMatch[1]);
        let deliveryTime = 30;
        const timeMatch = pageText.match(/(\d+)\s*min/i);
        if (timeMatch)
            deliveryTime = parseInt(timeMatch[1]);
        this.log(`[Playwright] Restaurant: ${restaurantName} | Rating: ${rating} | ETA: ${deliveryTime} min`);
        this.log(`[Playwright] Delivery URL: ${currentUrl}`);
        return [{
                restaurant: restaurantName,
                rating: rating,
                deliveryTime: deliveryTime,
                orderUrl: currentUrl,
                menu: []
            }];
    }
    // Navigate directly to the pre-extracted /order URL — no second DOM search needed
    async getMenuAndSelect(orderUrl, restaurantName, itemQuery) {
        if (!this.page)
            throw new Error("Scraper not initialized");
        this.log(`[Playwright] Navigating directly to delivery page: ${orderUrl}`);
        await this.page.goto(orderUrl, { timeout: 15000, waitUntil: 'commit' }).catch(() => { });
        this.log("[Playwright] Waiting for menu to load...");
        try {
            await this.page.waitForSelector('h4', { timeout: 15000 });
            await this.page.waitForTimeout(2000); // Let menu items render
        }
        catch (e) {
            throw new Error("Failed to load restaurant delivery menu page.");
        }
        this.log(`[Playwright] Searching menu for item: ${itemQuery}...`);
        const itemNode = this.page.getByText(new RegExp(itemQuery, 'i')).first();
        try {
            await itemNode.waitFor({ timeout: 10000 });
        }
        catch (e) {
            throw new Error(`Item '${itemQuery}' was not found on the menu of ${restaurantName}.`);
        }
        this.log(`[Playwright] Item found. Attempting to add to cart...`);
        let addedToCart = false;
        // Strategy 1: Find a container (div/section) that has BOTH the item name and an ADD button
        try {
            const itemContainer = this.page.locator('div, section')
                .filter({ hasText: new RegExp(`^.*${itemQuery}.*$`, 'i') })
                .filter({ has: this.page.getByText('ADD', { exact: true }) })
                .first();
            await itemContainer.getByText('ADD', { exact: true }).first().click({ timeout: 5000 });
            addedToCart = true;
            this.log(`[Playwright] Clicked ADD button (Strategy 1: container match).`);
        }
        catch (e) {
            this.log(`[Playwright] Strategy 1 failed, trying next...`);
        }
        // Strategy 2: Find any button/element with text "ADD" or "Add" on the page
        if (!addedToCart) {
            try {
                const addBtn = this.page.getByText('ADD', { exact: true }).first();
                await addBtn.click({ timeout: 5000 });
                addedToCart = true;
                this.log(`[Playwright] Clicked first ADD button on page (Strategy 2).`);
            }
            catch (e) {
                this.log(`[Playwright] Strategy 2 failed, trying next...`);
            }
        }
        // Strategy 3: Look for a "+" button or any button with role near the item
        if (!addedToCart) {
            try {
                const plusBtn = this.page.locator('button, div[role="button"]')
                    .filter({ hasText: /^(\+|add)$/i })
                    .first();
                await plusBtn.click({ timeout: 5000 });
                addedToCart = true;
                this.log(`[Playwright] Clicked +/add button (Strategy 3).`);
            }
            catch (e) {
                this.log(`[Playwright] Strategy 3 failed.`);
            }
        }
        if (!addedToCart) {
            throw new Error(`Could not find any Add/+ button for "${itemQuery}" on the menu.`);
        }
        this.log(`[Playwright] Successfully added to cart.`);
        await this.page.waitForTimeout(2000);
    }
    async executeOrder() {
        if (!this.page)
            throw new Error("Scraper not initialized");
        this.log("[Playwright] Executing checkout flow...");
        try {
            const continueBtn = this.page.getByText('Continue', { exact: false }).first();
            await continueBtn.click({ timeout: 5000 }).catch(() => { });
            this.log("[Playwright] Waiting for cart page/modal to stabilize...");
            await this.page.waitForTimeout(3000);
            this.log("[Playwright] Attempting to select Wallet payment method...");
            const placeOrderBtn = this.page.getByText('Place Order', { exact: false }).first();
            this.log("[Playwright] Clicking 'Place Order'...");
            await placeOrderBtn.click({ timeout: 10000 });
            this.log("[Playwright] Validating transaction status with Zomato servers...");
            await this.page.waitForTimeout(4000);
            const pageText = await this.page.content();
            if (pageText.toLowerCase().includes('insufficient') || pageText.toLowerCase().includes('low balance') || pageText.toLowerCase().includes('add money')) {
                throw new Error("Insufficient Zomato Wallet Balance detected by UI.");
            }
            else if (pageText.toLowerCase().includes('something went wrong') || pageText.toLowerCase().includes('failed')) {
                throw new Error("Zomato Transaction Failed.");
            }
            return { success: true };
        }
        catch (err) {
            this.log(`[Playwright] Checkout Hard Failure: ${err.message}`);
            throw err;
        }
    }
}
exports.ZomatoScraper = ZomatoScraper;
