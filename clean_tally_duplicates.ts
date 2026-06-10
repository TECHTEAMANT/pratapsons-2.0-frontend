import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

const supabase = createClient(
  process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
);

async function clean() {
  const { data, error } = await supabase
    .from('tally_sync')
    .select('id, invoice_number, created_at')
    .eq('record_type', 'payment_receipt_advance')
    .order('created_at', { ascending: true });

  if (error) throw error;
  
  const seen = new Set();
  const toDelete = [];
  
  for (const row of data) {
    if (seen.has(row.invoice_number)) {
      toDelete.push(row.id);
    } else {
      seen.add(row.invoice_number);
    }
  }
  
  console.log(`Found ${toDelete.length} duplicates to delete.`);
  
  if (toDelete.length > 0) {
    // Delete in chunks
    for(let i=0; i<toDelete.length; i+=100) {
      const chunk = toDelete.slice(i, i+100);
      const { error: delError } = await supabase.from('tally_sync').delete().in('id', chunk);
      if (delError) console.error(delError);
      else console.log(`Deleted chunk of ${chunk.length}`);
    }
  }
}
clean();
