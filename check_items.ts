import * as fs from 'fs';
const data = JSON.parse(fs.readFileSync('../backend/Pratap-sons-retail-backend/po_data.json', 'utf8'));
console.table(data[0].purchase_items.map((i: any) => ({
  design: i.design_no,
  cost: i.cost_per_item,
  qty: i.quantity,
  mrp: i.mrp,
  gst: i.gst_logic
})));
console.table(data[1].purchase_items.map((i: any) => ({
  design: i.design_no,
  cost: i.cost_per_item,
  qty: i.quantity,
  mrp: i.mrp,
  gst: i.gst_logic
})));
