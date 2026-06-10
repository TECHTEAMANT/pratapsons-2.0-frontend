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
      
      // Calculate totals to see if they match
      let itemSum = payload.items.reduce((sum: number, item: any) => sum + item.amount, 0);
      let otherLedgerSum = payload.otherLedger.reduce((sum: number, item: any) => sum + item.amount, 0);
      let calculatedTotal = itemSum + otherLedgerSum;
      
      console.log(`Payload Amount: ${payload.amount}`);
      console.log(`Item Sum: ${itemSum}`);
      console.log(`Other Ledger Sum: ${otherLedgerSum}`);
      console.log(`Calculated Total: ${calculatedTotal}`);
      console.log(`Difference: ${calculatedTotal - payload.amount}`);
      
      if (Math.abs(calculatedTotal - payload.amount) > 0.05) {
        console.log(`❌ ERROR: Total amount mismatch!`);
        console.log('Other Ledgers:', JSON.stringify(payload.otherLedger, null, 2));
      } else {
        console.log(`✅ Success: Totals match.`);
      }
      
    } catch (e: any) {
      console.error(`Error processing PO:`, e.message);
    }
  }
}

testSync().catch(console.error);
