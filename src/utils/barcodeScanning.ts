import { inventoryApi } from '../lib/api';

export interface BarcodeInfo {
  barcode_8digit: string;
  barcode_structured: string;
  design_no: string;
  product_group: any;
  product_group_name: string;
  color: any;
  color_name: string;
  size: any;
  size_name: string;
  vendor: any;
  vendor_name: string;
  vendor_code: string;
  cost_actual: number;
  mrp: number;
  mrp_markup_percent: number;
  gst_logic: string;
  available_quantity: number;
  total_quantity: number;
  floor: string;
  floor_name: string;
  order_number: string | null;
  photos: string[];
  description: string;
  status: string;
  discount_type: string | null;
  discount_value: number | null;
  discount_start_date: string | null;
  discount_end_date: string | null;
  hsn_code: string | null;
}

function mapInventoryItemToBarcodeInfo(item: any): BarcodeInfo {
  return {
    barcode_8digit: item.barcode_alias_8digit,
    barcode_structured: item.barcode_structured,
    design_no: item.design_no,
    product_group: item.product_group,
    product_group_name: item.product_group?.name || '',
    color: item.color,
    color_name: item.color?.name || '',
    size: item.size,
    size_name: item.size?.name || '',
    vendor: item.vendor,
    vendor_name: item.vendor?.name || '',
    vendor_code: item.vendor?.vendor_code || '',
    cost_actual: item.cost_actual,
    mrp: item.mrp,
    mrp_markup_percent: item.mrp_markup_percent || 100,
    gst_logic: item.gst_logic,
    available_quantity: item.available_quantity,
    total_quantity: item.total_quantity,
    floor: item.floor?.id,
    floor_name: item.floor?.name || '',
    order_number: item.order_number,
    photos: item.photos || [],
    description: item.description || '',
    status: item.status,
    discount_type: item.discount_type || null,
    discount_value: item.discount_value || null,
    discount_start_date: item.discount_start_date || null,
    discount_end_date: item.discount_end_date || null,
    hsn_code: item.hsn_code || item.product_group?.hsn_code || null,
  };
}

export async function scanBarcode(code: string): Promise<BarcodeInfo | null> {
  try {
    const res = await inventoryApi.search({ barcode: code, status: 'active' });
    if (!res.success || !res.data) return null;

    const items = Array.isArray(res.data) ? res.data : [res.data];
    const item = items[0];
    if (!item) return null;

    return mapInventoryItemToBarcodeInfo(item);
  } catch (err) {
    console.error('Error in scanBarcode:', err);
    return null;
  }
}

export async function updateBarcodeQuantity(barcode_8digit: string, quantityChange: number): Promise<boolean> {
  try {
    // First find the inventory item by barcode
    const searchRes = await inventoryApi.search({ barcode: barcode_8digit });
    if (!searchRes.success || !searchRes.data) return false;

    const items = Array.isArray(searchRes.data) ? searchRes.data : [searchRes.data];
    const item = items[0];
    if (!item) return false;

    const newQuantity = (item.available_quantity || 0) + quantityChange;
    if (newQuantity < 0) {
      console.error('Insufficient quantity');
      return false;
    }

    const updateRes = await inventoryApi.adjustQuantity(item.id, { quantityChange });
    return updateRes.success;
  } catch (err) {
    console.error('Error updating quantity:', err);
    return false;
  }
}

export async function getAvailableBarcodes(filters?: {
  vendor?: string;
  product_group?: string;
  design_no?: string;
  order_number?: string;
  floor?: string;
  search?: string;
  limit?: number;
}): Promise<BarcodeInfo[]> {
  try {
    const params: Record<string, string> = { status: 'active', min_quantity: '1' };
    
    // Add defensive check for object parameters (common source of [object Object] in URL)
    const extractId = (val: any) => (typeof val === 'object' && val !== null) ? (val.id || val.value || JSON.stringify(val)) : val;

    if (filters?.vendor) params.vendor = extractId(filters.vendor);
    if (filters?.product_group) params.product_group = extractId(filters.product_group);
    if (filters?.design_no) params.design_no = extractId(filters.design_no);
    if (filters?.order_number) params.order_number = extractId(filters.order_number);
    if (filters?.floor) params.floor = extractId(filters.floor);
    if (filters?.search) params.search = extractId(filters.search);
    if (filters?.limit) params.limit = filters.limit.toString();

    const res = await inventoryApi.findAll(params);
    if (!res.success || !res.data) return [];

    // Handle both straight arrays and paginated response objects
    let items: any[] = [];
    if (Array.isArray(res.data)) {
      items = res.data;
    } else if (res.data && typeof res.data === 'object' && Array.isArray((res.data as any).data)) {
      items = (res.data as any).data;
    } else {
      console.warn('Unexpected inventory API response structure:', res.data);
    }
    
    return items.map(mapInventoryItemToBarcodeInfo);
  } catch (err) {
    console.error('Error in getAvailableBarcodes:', err);
    return [];
  }
}

export async function batchScanBarcodes(codes: string[]): Promise<BarcodeInfo[]> {
  if (!codes || codes.length === 0) return [];

  // Split into chunks of 100 to avoid "URI Too Long" errors
  const CHUNK_SIZE = 100;
  const chunks = [];
  for (let i = 0; i < codes.length; i += CHUNK_SIZE) {
    chunks.push(codes.slice(i, i + CHUNK_SIZE));
  }

  try {
    const results = await Promise.all(
      chunks.map(async (chunk) => {
        const res = await inventoryApi.findAll({ 
          barcode_alias_8digit: chunk.join(','), 
          limit: chunk.length 
        });
        
        let items: any[] = [];
        if (Array.isArray(res.data)) {
          items = res.data;
        } else if (res.data && typeof res.data === 'object' && Array.isArray((res.data as any).data)) {
          items = (res.data as any).data;
        }
        return items;
      })
    );
    
    const allItems = results.flat();
    return allItems.map(mapInventoryItemToBarcodeInfo);
  } catch (err) {
    console.error('Error in batchScanBarcodes:', err);
    return [];
  }
}

