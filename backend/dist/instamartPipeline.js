"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runInstamartPipeline = runInstamartPipeline;
exports.executeInstamartOrderAfterAP2 = executeInstamartOrderAfterAP2;
async function parseInstamartIntent(prompt) {
    const items = [];
    // Basic regex parser for "Get me 2 packets of milk and 1 bread in X min"
    let delay = 0;
    const timeMatch = prompt.match(/in\s+(\d+)\s*(min|hour|hr)/i);
    if (timeMatch) {
        delay = parseInt(timeMatch[1]);
        if (timeMatch[2].startsWith('h'))
            delay *= 60;
    }
    // Remove the delay part so it doesn't interfere
    let itemsStr = prompt.replace(/in\s+\d+\s*(min|hour|hr|minutes|hours)s?/i, '').trim();
    // Remove trailing "to [address]" or "for [address]"
    itemsStr = itemsStr.replace(/\s+to\s+(?:my\s+)?.*$/i, '').trim();
    itemsStr = itemsStr.replace(/^(get me|order|i need|buy)\s+/i, '');
    const parts = itemsStr.split(/\s+and\s+|,/i);
    for (const part of parts) {
        const p = part.trim();
        if (!p)
            continue;
        // Extract quantity (e.g. "2 packets of milk", "1 bread")
        const qtyMatch = p.match(/^(\d+)\s+(?:packets? of\s+|pcs? of\s+|pieces? of\s+)?(.+)/i);
        if (qtyMatch) {
            items.push({ quantity: parseInt(qtyMatch[1]), name: qtyMatch[2].trim() });
        }
        else {
            items.push({ quantity: 1, name: p });
        }
    }
    return { items, timeDelayMin: delay };
}
async function runInstamartPipeline(message, deps) {
    const { mcpClient, db, emitLog, emitStateChange, emitDomainEvent, getRealAddress } = deps;
    let currentOrderId = null;
    let cartToPay = 0;
    try {
        emitStateChange('analyzing');
        emitLog('info', 'agent', `Analyzing Instamart request: "${message}"`);
        const intent = await parseInstamartIntent(message);
        if (!intent || intent.items.length === 0) {
            throw new Error('Could not extract items from prompt. Please specify what you want to order.');
        }
        emitLog('info', 'agent', `Parsed intent: ${intent.items.length} items. Delay: ${intent.timeDelayMin || 0} min.`);
        emitStateChange('resolving_address');
        const address = await getRealAddress();
        if (!address)
            throw new Error('No delivery address found.');
        const addressLabel = address.annotation ? `${address.annotation} (${address.address})` : address.address;
        emitLog('info', 'agent', `Using delivery address: ${addressLabel}`);
        emitDomainEvent('address_resolved', { id: address.id, label: addressLabel });
        emitStateChange('building_cart');
        emitLog('info', 'mcp', 'Clearing Instamart cart...');
        try {
            await mcpClient.clearInstamartCart();
        }
        catch (_) { }
        const foundItems = [];
        for (const item of intent.items) {
            emitLog('info', 'mcp', `Searching for: ${item.name}`);
            const searchRes = await mcpClient.searchProducts(item.name, address.id);
            let bestItem = null;
            if (searchRes && searchRes.results && searchRes.results.length > 0) {
                bestItem = searchRes.results[0]; // pick first match
            }
            else if (searchRes && searchRes.categories) {
                for (const cat of searchRes.categories) {
                    if (cat.items && cat.items.length > 0) {
                        bestItem = cat.items[0];
                        break;
                    }
                }
            }
            if (bestItem) {
                foundItems.push({
                    itemId: bestItem.id,
                    name: bestItem.name,
                    quantity: item.quantity,
                    price: bestItem.price || bestItem.defaultPrice || 0
                });
                emitLog('info', 'agent', `Found match: ${bestItem.name} @ ₹${(bestItem.price || bestItem.defaultPrice || 0)}`);
            }
            else {
                emitLog('warn', 'agent', `Could not find exact match for ${item.name}`);
            }
        }
        if (foundItems.length === 0) {
            throw new Error('Could not find any of the requested items on Instamart.');
        }
        emitLog('info', 'mcp', 'Adding items to cart...');
        const updateRes = await mcpClient.updateInstamartCart(foundItems, address.id);
        emitLog('info', 'mcp', 'Fetching cart breakdown...');
        const cart = await mcpClient.getInstamartCart(address.id);
        cartToPay = cart.total || cart.toPay || foundItems.reduce((acc, it) => acc + (it.price * it.quantity), 0);
        emitLog('info', 'agent', `Cart ready! Subtotal: ₹${cart.subtotal || 0}, Delivery: ₹${cart.deliveryFee || 0}, Total: ₹${cartToPay}`);
        // Emit AP2
        emitStateChange('requesting_ap2');
        emitDomainEvent('im_ap2_required', {
            items: foundItems,
            subtotal: cart.subtotal || 0,
            deliveryFee: cart.deliveryFee || 0,
            taxes: cart.taxes || 0,
            toPay: cartToPay,
            delay: intent.timeDelayMin || 0
        });
        // Wait for AP2 (The UI will call /api/ap2-authorize which we will need to handle for IM too)
        // Actually, in the current design, AP2 sets a global state and continues when `schedule_order` is hit or similar.
        // Let's emit im_cart_ready to show the cart.
        emitDomainEvent('im_cart_ready', {
            items: foundItems,
            toPay: cartToPay,
            delay: intent.timeDelayMin || 0
        });
    }
    catch (err) {
        emitStateChange('error');
        emitLog('error', 'agent', err.message || 'Pipeline failed');
        emitDomainEvent('error', { message: err.message });
    }
}
async function executeInstamartOrderAfterAP2(deps, imData) {
    const { mcpClient, db, emitLog, emitStateChange, emitDomainEvent, getRealAddress, cancellableSleep } = deps;
    let signal = deps.scheduledOrderAbort?.signal;
    try {
        const address = await getRealAddress();
        if (imData.delay > 0) {
            emitStateChange('scheduling_order');
            emitLog('info', 'agent', `Scheduling order for ${imData.delay} min from now.`);
            emitDomainEvent('im_order_queued', { delay: imData.delay });
            if (signal)
                await cancellableSleep(imData.delay * 60000, signal);
        }
        emitStateChange('placing_order');
        emitDomainEvent('im_order_placing', {});
        emitLog('info', 'mcp', 'Placing Instamart checkout...');
        let orderId = `IM-${Date.now()}`;
        if (deps.enableRealOrder) {
            const orderResult = await mcpClient.checkoutInstamart(address.id, 'Swiggy Money'); // assuming wallet
            if (typeof orderResult === 'string') {
                const match = orderResult.match(/order\s*(?:id|#)[:\s]*([A-Za-z0-9-]+)/i);
                if (match)
                    orderId = match[1];
            }
            else if (orderResult?.orderId) {
                orderId = orderResult.orderId;
            }
        }
        else {
            emitLog('info', 'agent', 'ENABLE_REAL_ORDER is false. Simulating checkout for Instamart.');
            await new Promise(r => setTimeout(r, 2000));
        }
        emitLog('info', 'agent', `✅ Instamart Order Placed! ID: ${orderId}`);
        emitDomainEvent('im_order_placed', { orderId, status: 'placed' });
        emitStateChange('tracking');
        // DB Save
        try {
            await db.run(`INSERT INTO orders (order_id, restaurant, restaurant_id, item, amount, delivery_fee, taxes, total, payment_method, status, source, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, orderId, 'Instamart', 'instamart', imData.items.map((i) => `${i.quantity}x ${i.name}`).join(', '), imData.subtotal, imData.deliveryFee, imData.taxes, imData.toPay, 'Wallet', 'Placed', 'mcp', new Date().toISOString());
        }
        catch (_) { }
    }
    catch (err) {
        if (err.name === 'OrderCancelledError') {
            emitLog('info', 'agent', 'Instamart order cancelled by user.');
            emitDomainEvent('order_cancelled', { reason: 'User cancelled' });
            emitStateChange('idle');
        }
        else {
            emitStateChange('error');
            emitLog('error', 'agent', `Checkout failed: ${err.message}`);
            emitDomainEvent('im_order_failed', { error: err.message });
        }
    }
}
//# sourceMappingURL=instamartPipeline.js.map