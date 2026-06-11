import { SwiggyMCPClient } from '/Users/tandonhawes/Documents/Work/ai-food-agent/backend/src/mcpClient';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

// Load env
const envPath = '/Users/tandonhawes/Documents/Work/ai-food-agent/backend/.env';
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
}

async function testSearch() {
  const mcpClient = new SwiggyMCPClient(true, 'im');
  
  if (mcpClient.oauthManager.isAuthenticated) {
    await mcpClient.connect();
    
    const addressId = '809441256'; // Will find an address dynamically
    const addresses = await mcpClient.getAddresses();
    const addr = addresses[0].id;
    
    console.log(`\n--- Test 1: Full String ---`);
    const q1 = "milk";
    try {
      const res1 = await mcpClient.searchProducts(q1, addr);
      console.log(`Raw result type:`, typeof res1);
      console.log(`Raw result:\n`, res1);
    } catch(e: any) { console.error(e.message); }

    console.log(`\n--- Test 2: Shortened String ---`);
    const q2 = "Bajaj Frore Turbo 1200mm Ceiling Fan";
    try {
      const res2 = await mcpClient.searchProducts(q2, addr);
      console.log(`Found: ${res2.results?.length || 0} items`);
      if (res2.results && res2.results.length > 0) console.log(res2.results[0].name);
    } catch(e: any) { console.error(e.message); }

    console.log(`\n--- Test 3: Truncated Full String ---`);
    const q3 = "Bajaj Frore Turbo 1200mm | Bee Stars Rated Energy Efficient";
    try {
      const res3 = await mcpClient.searchProducts(q3, addr);
      console.log(`Found: ${res3.results?.length || 0} items`);
      if (res3.results && res3.results.length > 0) console.log(res3.results[0].name);
    } catch(e: any) { console.error(e.message); }

  } else {
    console.log('Not authenticated');
  }
}

testSearch().catch(console.error);
