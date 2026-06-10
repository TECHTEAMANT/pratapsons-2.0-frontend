import fs from 'fs';
import { mapPurchaseToAccountsNTax } from './src/utils/tally_test';

async function testSync() {
  const data = JSON.parse(fs.readFileSync('../backend/Pratap-sons-retail-backend/po_data.json', 'utf8'));
  
  for (const po of data) {
    console.log(`\n===========================================`);
    console.log(`Testing PO: ${po.invoice_number}`);
    
    try {
      // Massage data to match frontend API response structure
      po.purchase_items.forEach((item: any) => {
        item.product_groups = item.product_group;
        item.total_cost = item.cost_per_item * item.quantity;
      });
      
      const enrichedPO = {
        ...po,
        vendors: po.vendor,
        vendor: po.vendor,
      };

      const payload = await mapPurchaseToAccountsNTax(enrichedPO);
      
      console.log(JSON.stringify(payload, null, 2));
      
    } catch (e: any) {
      console.error(`Error processing PO:`, e.message);
    }
  }
}

testSync().catch(console.error);
