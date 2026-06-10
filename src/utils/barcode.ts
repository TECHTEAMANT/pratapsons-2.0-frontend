import { inventoryApi, mastersApi } from '../lib/api';

const CRAZYWOMEN_MAP: Record<string, string> = {
  '0': 'C', '1': 'R', '2': 'A', '3': 'Z', '4': 'Y',
  '5': 'W', '6': 'O', '7': 'M', '8': 'E', '9': 'N'
};

export function encodeCost(cost: number): string {
  const costStr = Math.floor(cost).toString();
  return costStr.split('').map(digit => CRAZYWOMEN_MAP[digit] || digit).join('');
}

export async function generateUniqueOrderNumber(): Promise<string> {
  try {
    // Use inventory count from backend
    const res = await inventoryApi.findAll();
    const count = Array.isArray(res.data) ? res.data.length : 0;
    const orderNum = count + 1;
    return `ORD${orderNum.toString().padStart(6, '0')}`;
  } catch {
    // Fallback to timestamp-based order number
    return `ORD${Date.now().toString().slice(-6)}`;
  }
}

export async function generateBarcodeForItem(itemData: {
  productGroupId: string;
  colorId: string;
  sizeId: string;
  designNo: string;
  vendorId: string;
  cost: number;
  payoutCode?: string;
}): Promise<string> {
  const [pgRes, colorRes, sizeRes, vendorRes] = await Promise.all([
    mastersApi.getProductGroups(),
    mastersApi.getColors(),
    mastersApi.getSizes(),
    mastersApi.getVendors(),
  ]);

  const groups = Array.isArray(pgRes.data) ? pgRes.data : [];
  const colors = Array.isArray(colorRes.data) ? colorRes.data : [];
  const sizes = Array.isArray(sizeRes.data) ? sizeRes.data : [];
  const vendors = Array.isArray(vendorRes.data) ? vendorRes.data : [];

  const pg = groups.find((g: any) => g.id === itemData.productGroupId);
  const color = colors.find((c: any) => c.id === itemData.colorId);
  const size = sizes.find((s: any) => s.id === itemData.sizeId);
  const vendor = vendors.find((v: any) => v.id === itemData.vendorId);

  if (!pg || !color || !size || !vendor) {
    throw new Error('Failed to fetch master data for barcode generation');
  }

  const costEncoded = encodeCost(itemData.cost);
  const orderNumber = await generateUniqueOrderNumber();

  const parts = [
    pg.group_code,
    color.color_code,
    size.size_code,
    itemData.designNo,
    vendor.vendor_code,
    costEncoded,
    orderNumber,
  ];

  if (itemData.payoutCode) {
    parts.push(itemData.payoutCode);
  }

  return parts.join('-');
}
