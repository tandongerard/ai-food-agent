interface InstamartOrderDetails {
  items: Array<{ name: string; quantity: number }>;
  timeDelayMin?: number;
}

async function parseInstamartIntent(prompt: string): Promise<InstamartOrderDetails | null> {
  const items: Array<{ name: string; quantity: number }> = [];
  
  // Basic regex parser for "Get me 2 packets of milk and 1 bread in X min"
  let delay = 0;
  const timeMatch = prompt.match(/in\s+(\d+)\s*(min|hour|hr)/i);
  if (timeMatch) {
    delay = parseInt(timeMatch[1]);
    if (timeMatch[2].startsWith('h')) delay *= 60;
  }

  // Remove the delay part so it doesn't interfere
  let itemsStr = prompt.replace(/in\s+\d+\s*(min|hour|hr|minutes|hours)s?/i, '').trim();
  
  // Remove trailing "to [address]" or "for [address]"
  itemsStr = itemsStr.replace(/\s+to\s+(?:my\s+)?.*$/i, '').trim();

  itemsStr = itemsStr.replace(/^(get me|order|i need|buy)\s+/i, '');

  const parts = itemsStr.split(/\s+and\s+|,/i);
  for (const part of parts) {
    const p = part.trim();
    if (!p) continue;
    // Extract quantity (e.g. "2 packets of milk", "1 bread")
    const qtyMatch = p.match(/^(\d+)\s+(?:packets? of\s+|pcs? of\s+|pieces? of\s+)?(.+)/i);
    if (qtyMatch) {
      items.push({ quantity: parseInt(qtyMatch[1]), name: qtyMatch[2].trim() });
    } else {
      items.push({ quantity: 1, name: p });
    }
  }

  return { items, timeDelayMin: delay };
}

export async function runInstamartPipeline(
  message: string,
  deps: {
    mcpClient: any;
    db: any;
    emitLog: (level: any, source: string, message: string) => void;
    emitStateChange: (state: any) => void;
    emitDomainEvent: (type: string, data?: any) => void;
    getRealAddress: (...args: any[]) => any;
    cancellableSleep: (ms: number, signal: AbortSignal) => Promise<void>;
    scheduledOrderAbort: AbortController | null;
  }
) {
  const { mcpClient, db, emitLog, emitStateChange, emitDomainEvent, getRealAddress } = deps;
  let currentOrderId: string | null = null;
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
    if (!address) throw new Error('No delivery address found.');
    
    const addressLabel = address.annotation ? `${address.annotation} (${address.address})` : address.address;
    emitLog('info', 'agent', `Using delivery address: ${addressLabel}`);
    emitDomainEvent('address_resolved', { id: address.id, label: addressLabel });

    emitStateChange('building_cart');
    emitLog('info', 'mcp', 'Clearing Instamart cart...');
    try { await mcpClient.clearInstamartCart(); } catch (_) {}

    const foundItems = [];
    
    for (const item of intent.items) {
      emitLog('info', 'mcp', `Searching for: ${item.name}`);
      const searchRes = await mcpClient.searchProducts(item.name, address.id);
      emitLog('info', 'mcp', `searchProducts returned type: ${typeof searchRes}`);
      if (typeof searchRes === 'string') {
         emitLog('info', 'mcp', `Raw search text: ${searchRes.substring(0, 200)}...`);
      }
      
      let bestItem = null;
      if (searchRes && searchRes.products && searchRes.products.length > 0) {
        // Instamart schema: products[].variations[0]
        const product = searchRes.products[0];
        if (product && product.variations && product.variations.length > 0) {
           bestItem = product.variations[0];
        }
      } else if (searchRes && searchRes.results && searchRes.results.length > 0) {
        bestItem = searchRes.results[0]; // fallback
      }

      if (bestItem) {
        // Handle Instamart's schema (spinId) vs fallback schema
        const itemId = bestItem.spinId || bestItem.id;
        const name = bestItem.displayName || bestItem.name;
        const price = bestItem.price?.offerPrice || bestItem.price?.mrp || bestItem.price || bestItem.defaultPrice || 0;

        foundItems.push({
          itemId,
          name,
          quantity: item.quantity,
          price
        });
        emitLog('info', 'agent', `Found match: ${name} @ ₹${price}`);
      } else {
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
    
    let subtotal = 0;
    let deliveryFee = 0;
    let taxes = 0;
    let handlingFee = 0;
    let smallCartFee = 0;
    let toPay = 0;

    if (cart && cart.billBreakdown && cart.billBreakdown.lineItems) {
      for (const line of cart.billBreakdown.lineItems) {
        const val = parseFloat(line.value.replace(/[^0-9.]/g, '')) || 0;
        if (line.label === 'Item Total') subtotal = val;
        else if (line.label === 'Handling Fee') handlingFee = val;
        else if (line.label === 'Small Cart Fee') smallCartFee = val;
        else if (line.label === 'Delivery Partner Fee') deliveryFee = val;
        else if (line.label === 'GST and Charges') taxes = val;
      }
    }

    if (cart && cart.billBreakdown && cart.billBreakdown.toPay) {
      toPay = parseFloat(cart.billBreakdown.toPay.value.replace(/[^0-9.]/g, '')) || 0;
    } else if (cart && cart.cartTotalAmount) {
      toPay = parseFloat(cart.cartTotalAmount.replace(/[^0-9.]/g, '')) || 0;
    }

    // Fallbacks if parsing fails
    if (!subtotal) {
      subtotal = cart.subtotal || foundItems.reduce((acc, i) => acc + (i.price * i.quantity), 0);
    }
    if (!deliveryFee) {
      deliveryFee = cart.deliveryFee || 0;
    }
    if (!taxes) {
      taxes = cart.taxes || 0;
    }
    if (!toPay) {
      toPay = cart.toPay || (subtotal + deliveryFee + taxes + handlingFee + smallCartFee);
    }

    emitLog('info', 'agent', `Cart ready! Subtotal: ₹${subtotal}, Delivery: ₹${deliveryFee}, Handling: ₹${handlingFee}, Small Cart: ₹${smallCartFee}, Taxes: ₹${taxes}, Total: ₹${toPay}`);

    // Extract available payment methods from cart response
    const finalCartStr = typeof cart === 'string' ? cart : JSON.stringify(cart);
    let paymentMethod: string | null = null;
    
    // Try plain text format first
    const plainTextMatch = finalCartStr.match(/payment\s*methods?\s*:\s*(.+?)(?:\n|$|Cart widget)/i);
    if (plainTextMatch) {
      const methodsText = plainTextMatch[1].trim();
      const methods = methodsText.split(/,\s*/).map(m => m.trim()).filter(Boolean);
      if (methods.length > 0) {
        paymentMethod = methods[0];
        emitLog('info', 'agent', `Available payment methods: ${methods.join(', ')}. Using: ${paymentMethod}`);
      }
    }
    
    // Fallback: try JSON array format
    if (!paymentMethod) {
      const jsonMatch = finalCartStr.match(/availablePaymentMethods[":\s]*\[([^\]]+)\]/i);
      if (jsonMatch) {
        const methods = jsonMatch[1].match(/"([^"]+)"/g);
        if (methods && methods.length > 0) {
          paymentMethod = methods[0].replace(/"/g, '');
          emitLog('info', 'agent', `Available payment methods: ${methods.map(m => m.replace(/"/g, '')).join(', ')}. Using: ${paymentMethod}`);
        }
      }
    }
    
    if (!paymentMethod) {
      paymentMethod = 'Cash on Delivery'; // Default fallback
      emitLog('info', 'agent', 'Could not detect payment methods from cart. Defaulting to Cash on Delivery.');
    }

    // Emit AP2
    emitStateChange('requesting_ap2');
    emitLog('info', 'agent', 'Cart built. Awaiting user AP2 authorization.');
    
    emitDomainEvent('im_ap2_required', {
      items: foundItems,
      subtotal,
      deliveryFee,
      taxes,
      handlingFee,
      smallCartFee,
      toPay,
      delay: intent.timeDelayMin || 0,
      paymentMethod
    });

  } catch (err: any) {
    emitStateChange('error');
    emitLog('error', 'agent', err.message || 'Pipeline failed');
    emitDomainEvent('error', { message: err.message });
  }
}

export async function executeInstamartOrderAfterAP2(
  deps: {
    mcpClient: any;
    db: any;
    emitLog: (level: any, source: string, message: string) => void;
    emitStateChange: (state: any) => void;
    emitDomainEvent: (type: string, data?: any) => void;
    getRealAddress: (...args: any[]) => any;
    cancellableSleep: (ms: number, signal: AbortSignal) => Promise<void>;
    scheduledOrderAbort: AbortController | null;
    enableRealOrder: boolean;
  },
  imData: any
) {
  const { mcpClient, db, emitLog, emitStateChange, emitDomainEvent, getRealAddress, cancellableSleep } = deps;
  let signal = deps.scheduledOrderAbort?.signal;

  try {
    if (!deps.enableRealOrder) {
      emitLog('info', 'agent', '🛒 CART-ONLY MODE — items added to your Swiggy cart. Open the Swiggy app to complete checkout.');
      emitLog('info', 'agent', 'Set ENABLE_REAL_INSTAMART_ORDER=true in .env to place real orders.');
      emitDomainEvent('im_cart_ready', imData);
      emitStateChange('completed');
      return;
    }

    const address = await getRealAddress();
    if (imData.delay > 0) {
      emitStateChange('scheduling_order');
      emitLog('info', 'agent', `Scheduling order for ${imData.delay} min from now.`);
      emitDomainEvent('im_order_queued', { delay: imData.delay });
      if (signal) await cancellableSleep(imData.delay * 60000, signal);
    }

    emitStateChange('placing_order');
    emitDomainEvent('im_order_placing', {});
    emitLog('info', 'mcp', 'Placing Instamart checkout...');
    
    let orderId = `IM-${Date.now()}`;
    const orderResult = await mcpClient.checkoutInstamart(address.id, imData.paymentMethod || 'Swiggy Money'); // use detected method
    if (typeof orderResult === 'string') {
      const match = orderResult.match(/order\s*(?:id|#)[:\s]*([A-Za-z0-9-]+)/i);
      if (match) orderId = match[1];
    } else if (orderResult?.orderId) {
      orderId = orderResult.orderId;
    }
    
    emitLog('info', 'agent', `✅ Instamart Order Placed! ID: ${orderId}`);
    emitDomainEvent('im_order_placed', { orderId, status: 'placed', ...imData });
    emitStateChange('tracking');

    // DB Save
    try {
      await db.run(
        `INSERT INTO orders (order_id, restaurant, restaurant_id, item, amount, delivery_fee, taxes, total, payment_method, status, source, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        orderId,
        'Instamart',
        'instamart',
        imData.items.map((i: any) => `${i.quantity}x ${i.name}`).join(', '),
        imData.subtotal,
        imData.deliveryFee,
        imData.taxes,
        imData.toPay,
        imData.paymentMethod || 'Wallet',
        'Placed',
        'mcp',
        new Date().toISOString()
      );
    } catch (_) {}

  } catch (err: any) {
    if (err.name === 'OrderCancelledError') {
      emitLog('info', 'agent', 'Instamart order cancelled by user.');
      emitDomainEvent('order_cancelled', { reason: 'User cancelled' });
      emitStateChange('idle');
    } else {
      emitStateChange('error');
      emitLog('error', 'agent', `Checkout failed: ${err.message}`);
      emitDomainEvent('im_order_failed', { error: err.message });
    }
  }
}
