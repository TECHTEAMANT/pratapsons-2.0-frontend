const { createClient } = require('./node_modules/@supabase/supabase-js');
const fs = require('fs');
const env = fs.readFileSync('../backend/Pratap-sons-retail-backend/.env', 'utf8');
const urlMatch = env.match(/SUPABASE_URL=(.*)/);
const keyMatch = env.match(/SUPABASE_KEY=(.*)/);
if (!urlMatch || !keyMatch) { console.log('Env not found'); process.exit(1); }
const supabase = createClient(urlMatch[1].trim(), keyMatch[1].trim());

async function check() {
  const { data, error } = await supabase
    .from('sales_invoices')
    .select('invoice_number, net_payable, total_amount, payment_status, payment_mode, payment_details')
    .gte('invoice_date', '2026-02-01T00:00:00+05:30')
    .lte('invoice_date', '2026-06-09T23:59:59+05:30');

  if (error) { console.log(error); return; }

  console.log('Total sales invoices:', data.length);
  
  let zeroAmount = data.filter(d => Number(d.net_payable || 0) <= 0);
  console.log('Invoices with 0 net_payable:', zeroAmount.length);

  let emptyDetails = data.filter(d => Array.isArray(d.payment_details) && d.payment_details.length === 0);
  console.log('Invoices with empty array payment_details:', emptyDetails.length);
  
  let pendingNoDetails = emptyDetails.filter(d => d.payment_status === 'pending');
  console.log('Pending with empty array payment_details:', pendingNoDetails.length);
}
check();
