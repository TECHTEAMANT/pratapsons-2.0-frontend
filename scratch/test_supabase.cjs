require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');
const supabase = createClient(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_ANON_KEY);

async function test() {
    const { data, error } = await supabase.from('credit_coupons').select('*').limit(5);
    console.log("Data:", data);
    console.log("Error:", error);
}

test();
