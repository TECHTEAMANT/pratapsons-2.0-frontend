const fs = require('fs');

const content = fs.readFileSync('src/utils/tally.ts', 'utf8');

const ledgers = new Set();
const voucherTypes = new Set();
const partyLedgers = new Set(); // customer / supplier

// match voucherType: "..." or '...'
const vTypeRegex = /voucherType:\s*(["'])(.+?)\1/g;
let m;
while ((m = vTypeRegex.exec(content)) !== null) {
  voucherTypes.add(m[2]);
}

// match ledger: "..." or '...'
const ledgerRegex = /ledger:\s*(["'])(.+?)\1/g;
while ((m = ledgerRegex.exec(content)) !== null) {
  ledgers.add(m[2]);
}

// match customer: "..." or '...'
const customerRegex = /customer:\s*(["'])(.+?)\1/g;
while ((m = customerRegex.exec(content)) !== null) {
  partyLedgers.add(m[2]);
}

// match typeOfLedger: "..." or '...' (sometimes contains info)
const typeOfLedgerRegex = /typeOfLedger:\s*(["'])(.+?)\1/g;
const typeOfLedgers = new Set();
while ((m = typeOfLedgerRegex.exec(content)) !== null) {
  typeOfLedgers.add(m[2]);
}

// Match variables that hold ledger names like mainPartyLedger
const mainPartyRegex = /const\s+mainPartyLedger\s*=\s*(["'])(.+?)\1/g;
while ((m = mainPartyRegex.exec(content)) !== null) {
  partyLedgers.add(m[2]);
}

const retailCustomerRegex = /const\s+retailCustomer\s*=\s*(["'])(.+?)\1/g;
while ((m = retailCustomerRegex.exec(content)) !== null) {
  partyLedgers.add(m[2]);
}

console.log("=== VOUCHER TYPES ===");
console.log(Array.from(voucherTypes).join(', '));
console.log("\n=== ITEM / OTHER LEDGERS ===");
console.log(Array.from(ledgers).join(', '));
console.log("\n=== PARTY LEDGERS (Customer/Supplier Hardcoded) ===");
console.log(Array.from(partyLedgers).join(', '));
console.log("\n=== TYPE OF LEDGERS (Categories) ===");
console.log(Array.from(typeOfLedgers).join(', '));

