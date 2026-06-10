import { useState, useEffect, useRef } from 'react';
import { getToken, mastersApi, inventoryApi } from '../lib/api';
import { Package, Search, Image as ImageIcon, RefreshCw, Edit2, X, Save, Upload, Loader } from 'lucide-react';
import CameraModal from './CameraModal';
import { useCamera } from '../hooks/useCamera';
import SearchableSelect from './ui/searchable-select';
import { usePermissions } from '../hooks/usePermissions';
import { useAuth } from '../contexts/AuthContext';

interface GroupedItem {
  design_no: string;
  vendor_name: string;
  vendor_code: string;
  vendor_id: string;
  product_group_name: string;
  product_group_id: string;
  color_name: string;
  color_id: string;
  description: string;
  images: string[];
  sizes: Array<{
    batch_id: string;
    size_id: string;
    size_name: string;
    barcode_8digit: string;
    available: number;
    total: number;
    floor_name: string;
    floor_id: string;
    defective_qty: number;
    returned_qty: number;
    cost: number;
    mrp: number;
    invoice_no: string;
    vendor_invoice: string;
  }>;
  total_available: number;
  total_quantity: number;
  total_defective: number;
  total_returned: number;
  mrp: number;
  cost: number;
  order_number: string | null;
  gst_logic: string;
  mrp_markup_percent: number;
  hsn_code: string;
  from_product_master?: boolean;
}

export default function Inventory() {
  const { permissions, roleName } = usePermissions();
  const { user } = useAuth();
  const isVendor = roleName?.toLowerCase() === 'vendor';
  const [groupedItems, setGroupedItems] = useState<GroupedItem[]>([]);
  const [loading, setLoading] = useState(true);
  
  // New Filter States
  const [searchDesign, setSearchDesign] = useState('');
  const [searchBarcode, setSearchBarcode] = useState('');
  const [searchVendor, setSearchVendor] = useState(isVendor ? user?.vendor_id || '' : '');

  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<GroupedItem | null>(null);
  const [floors, setFloors] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [sizes, setSizes] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [imageUploading, setImageUploading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [invPage, setInvPage] = useState(1);
  const [invTotal, setInvTotal] = useState(0);
  const [invPerPage, setInvPerPage] = useState(20);
  const INV_PAGE_SIZE_OPTIONS = [10, 20, 50, 100];
  const requestCounter = useRef(0);
  // Camera for edit modal — always opens webcam via shared hook
  const editCamera = useCamera();

  useEffect(() => {
    loadMasterData();
  }, []);

  // Debounced search for all three filters
  useEffect(() => {
    const timer = setTimeout(() => {
      loadInventory(1, invPerPage);
      setInvPage(1);
    }, 500); 

    return () => clearTimeout(timer);
  }, [searchDesign, searchBarcode, searchVendor, invPerPage]);

  const loadMasterData = async () => {
    try {
      const [floorsRes, vendorsRes, sizesRes] = await Promise.all([
        mastersApi.getFloors(),
        mastersApi.getVendors(),
        mastersApi.getSizes()
      ]);
      setFloors(floorsRes.data || []);
      setVendors(vendorsRes.data || []);
      setSizes(sizesRes.data || []);
    } catch (err) {
      console.error('Error loading master data:', err);
    }
  };

  const BASE_URL = (import.meta.env.VITE_API_URL as string) || 'http://localhost:3000';

  const loadInventory = async (page = invPage, limit = invPerPage) => {
    const currentReqId = ++requestCounter.current;
    setLoading(true);
    try {
      const params: Record<string, string> = {
        limit: String(limit),
        page: String(page),
      };
      if (searchDesign) params['searchDesign'] = searchDesign;
      if (searchBarcode) params['searchBarcode'] = searchBarcode;
      if (searchVendor) params['searchVendor'] = searchVendor;
      
      const qs = new URLSearchParams(params).toString();
      const res = await fetch(`${BASE_URL}/api/inventory/grouped?${qs}`, {
        headers: { Authorization: `Bearer ${getToken() || ''}` },
      });
      const json = await res.json();
      if (currentReqId !== requestCounter.current) return; // Abort if newer request exists

      if (!res.ok || json.success === false) {
        throw new Error(json.message || 'Failed to load inventory');
      }
      setSearchError('');
      // Normalize sizes: server returns JSON array, ensure total_defective is computed
      const items = (json.data || []).map((item: any) => ({
        ...item,
        total_available: Number(item.total_available) || 0,
        total_quantity: Number(item.total_quantity) || 0,
        total_returned: Number(item.total_returned) || 0,
        total_defective: item.sizes.reduce((sum: number, s: any) => sum + (Number(s.defective_qty) || 0), 0),
        mrp: Number(item.mrp) || 0,
        cost: Number(item.cost) || 0,
        // Recover images by joining fragments and re-splitting by data:URL prefix
        images: (() => {
          const joined = Array.isArray(item.images) ? item.images.join(',') : (item.images || '');
          if (!joined) return [];
          // Split by "data:image" boundary but keep the prefix
          const parts = joined.split(/(?=data:image)/).map((p: string) => p.trim().replace(/^,|,$/g, '')).filter(Boolean);
          return parts;
        })(),
        sizes: (item.sizes || []).map((s: any) => ({
          ...s,
          available: Number(s.available) || 0,
          total: Number(s.total) || 0,
          defective_qty: Number(s.defective_qty) || 0,
          returned_qty: Number(s.returned_qty) || 0,
          cost: Number(s.cost) || 0,
          mrp: Number(s.mrp) || 0,
          invoice_no: s.invoice_no || '',
          vendor_invoice: s.vendor_invoice || '',
        })),
      }));
      setGroupedItems(items);
      setInvTotal(json.pagination?.total || 0);
    } catch (err: any) {
      console.error('Error loading inventory:', err);
      setSearchError(err.message || 'Error communicating with server');
    } finally {
      setLoading(false);
    }
  };

  // groupItemsByDesignVendor kept for reference but no longer called

  const handleEditItem = (item: GroupedItem) => {
    setEditingItem(item);
    setError('');
    setSuccess('');
    // Close any open camera when switching items
    if (editCamera.cameraOpen) editCamera.closeCamera();
  };

  const MAX_PHOTOS = 3;

  const handleEditImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingItem) return;
    if (!file.type.startsWith('image/')) { setError('Please select an image file'); return; }
    if (file.size > 5 * 1024 * 1024) { setError('Image size should be less than 5MB'); return; }
    if ((editingItem.images || []).length >= MAX_PHOTOS) { setError(`You can add up to ${MAX_PHOTOS} photos only`); return; }
    setImageUploading(true);
    setError('');
    const reader = new FileReader();
    reader.onloadend = () => {
      setEditingItem(prev => prev ? { ...prev, images: [...(prev.images || []), reader.result as string] } : null);
      setImageUploading(false);
    };
    reader.onerror = () => { setError('Failed to read image file'); setImageUploading(false); };
    reader.readAsDataURL(file);
    // Reset input so same file can be re-selected
    e.target.value = '';
  };

  // (camera logic handled by useCamera hook in editCamera)

  const handleSaveEdit = async () => {
    if (!editingItem) return;

    setSaving(true);
    setError('');

    try {
      // Validate quantities before sending
      for (const size of editingItem.sizes) {
        if (Number(size.available) > Number(size.total)) {
          setError(`Barcode ${size.barcode_8digit}: Available quantity cannot exceed total quantity.`);
          setSaving(false);
          return;
        }
      }

      const newPhotos = editingItem.images && editingItem.images.length > 0 ? editingItem.images : [];

      // Loop through all batches (sizes) in this design group and update them
      const updatePromises = editingItem.sizes.map(size => {
        const updatePayload: any = {
          updated_at: new Date().toISOString(),
          design_no: editingItem.design_no,
          cost_actual: editingItem.cost,
          mrp: editingItem.mrp,
          mrp_markup_percent: editingItem.mrp_markup_percent,
          gst_logic: editingItem.gst_logic,
          description: editingItem.description,
          hsn_code: editingItem.hsn_code,
          photos: newPhotos,
          floor: size.floor_id,
          size: size.size_id, // Allow changing size per batch
          available_quantity: Number(size.available) || 0,
          total_quantity: Number(size.total) || 0, 
        };

        return inventoryApi.update(size.batch_id, updatePayload);
      });

      await Promise.all(updatePromises);

      setSuccess('Inventory updated successfully!');
      setEditingItem(null);
      await loadInventory();

      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      console.error('Error updating inventory:', err);
      setError(err.message || 'Failed to update inventory');
    } finally {
      setSaving(false);
    }
  };

  const handleEditingItemFieldChange = (field: string, value: any) => {
    if (!editingItem) return;
    
    setEditingItem(prev => {
      if (!prev) return null;
      const updated = { ...prev, [field]: value };
      
      if (field === 'cost' || field === 'mrp_markup_percent' || field === 'gst_logic') {
        const cost = typeof updated.cost === 'string' ? parseFloat(updated.cost) : updated.cost;
        const markup = typeof updated.mrp_markup_percent === 'string' ? parseFloat(updated.mrp_markup_percent) : updated.mrp_markup_percent;
        
        if (cost) {
          const basePrice = cost * (1 + markup / 100);
          let gstMultiplier = 1.05;
          if (updated.gst_logic === 'AUTO_5_18') {
            const estimatedMRP = basePrice * 1.05;
            gstMultiplier = estimatedMRP < 2500 ? 1.05 : 1.18;
          }
          updated.mrp = parseFloat((basePrice * gstMultiplier).toFixed(2));
        }
      } else if (field === 'mrp') {
        const cost = typeof updated.cost === 'string' ? parseFloat(updated.cost) : updated.cost;
        const mrp = typeof updated.mrp === 'string' ? parseFloat(updated.mrp) : updated.mrp;
        
        if (cost && mrp) {
          let gstMultiplier = 1.05;
          if (updated.gst_logic === 'AUTO_5_18') {
            gstMultiplier = mrp < 2500 ? 1.05 : 1.18;
          } else if (updated.gst_logic === 'FLAT_5') {
            gstMultiplier = 1.05;
          }
          
          const basePrice = mrp / gstMultiplier;
          const markup = ((basePrice / cost) - 1) * 100;
          updated.mrp_markup_percent = parseFloat(markup.toFixed(2));
        }
      }
      
      return updated;
    });
  };


  const invTotalPages = Math.max(1, Math.ceil(invTotal / invPerPage));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center">
          <Package className="w-8 h-8 text-emerald-600 mr-3" />
          <div>
            <h1 className="text-3xl font-bold text-gray-800">Inventory</h1>
            <p className="text-sm text-gray-600">Real-time stock from barcode batches</p>
          </div>
        </div>
        <button
          onClick={() => { loadInventory(invPage); }}
          className="px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 text-white rounded-lg hover:from-emerald-700 hover:to-teal-700 transition flex items-center shadow-md"
        >
          <RefreshCw className="w-4 h-4 mr-2" />
          Refresh
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-lg p-6">
        <div className="mb-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                type="text"
                value={searchDesign}
                onChange={(e) => setSearchDesign(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                placeholder="Search Design No..."
              />
            </div>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                type="text"
                value={searchBarcode}
                onChange={(e) => setSearchBarcode(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                placeholder="Search Barcode..."
              />
            </div>
            <div className={`relative ${isVendor ? 'opacity-50 pointer-events-none' : ''}`}>
              <SearchableSelect
                options={[
                  { id: "", name: "All Vendors" },
                  ...vendors.map(v => ({ id: v.id, name: `${v.name} (${v.vendor_code})` }))
                ]}
                value={searchVendor}
                onChange={(val: string) => !isVendor && setSearchVendor(val)}
                placeholder={isVendor ? "Your Data Only" : "Search Vendor..."}
              />
            </div>
          </div>
          {searchError && (
            <div className="mt-3 text-sm text-red-600 bg-red-50 p-2 rounded border border-red-200">
              {searchError}
            </div>
          )}
        </div>

        <div className="mb-4">
          <p className="text-sm text-gray-600">
            Showing <span className="font-bold text-emerald-700">{groupedItems.length}</span> of <span className="font-bold text-emerald-700">{invTotal}</span> items • Total Available: <span className="font-bold text-emerald-700">{groupedItems.reduce((sum, item) => sum + item.total_available, 0)}</span>
          </p>
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600"></div>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedItems.map((item, idx) => (
              <div
                key={`${item.design_no}-${item.vendor_code}-${idx}`}
                className={`border-2 rounded-lg p-4 hover:shadow-lg transition ${
                  item.from_product_master
                    ? 'border-blue-200 bg-blue-50 hover:border-blue-400'
                    : item.total_defective > 0
                    ? 'border-red-400 bg-red-50 hover:border-red-500'
                    : 'border-gray-200 hover:border-emerald-300'
                }`}
              >
                <div className="flex gap-4">
                  <div className="flex-shrink-0 w-32 h-32 bg-gray-100 rounded-lg overflow-hidden flex items-center justify-center">
                    {item.images && item.images.length > 0 ? (
                      <img
                        src={item.images[0]}
                        alt={item.design_no}
                        className="w-full h-full object-cover cursor-pointer hover:opacity-80"
                        onClick={() => setSelectedImage(item.images[0])}
                        onError={(e) => {
                          e.currentTarget.src = '';
                          e.currentTarget.style.display = 'none';
                          e.currentTarget.parentElement!.innerHTML = '<div class="text-gray-400"><svg class="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg></div>';
                        }}
                      />
                    ) : (
                      <div className="text-gray-400">
                        <ImageIcon className="w-12 h-12" />
                      </div>
                    )}
                  </div>

                  <div className="flex-1">
                    <div className="flex items-start justify-between mb-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-xl font-bold text-gray-800">{item.design_no}</h3>
                          {item.from_product_master && (
                            <span className="text-xs font-semibold bg-blue-100 text-blue-700 border border-blue-300 px-2 py-0.5 rounded-full">
                              No Stock Received
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-gray-600 font-medium">
                          {item.product_group_name} • {item.color_name} • HSN: {item.hsn_code}
                        </p>
                        <p className="text-xs text-gray-500 mt-1">
                          Vendor: <span className="font-semibold">{item.vendor_name}</span> ({item.vendor_code})
                        </p>
                        {item.order_number && (
                          <p className="text-xs text-orange-600 font-semibold mt-1">
                            Order: {item.order_number}
                          </p>
                        )}
                        {item.description && (
                          <p className="text-sm text-gray-500 mt-1">{item.description}</p>
                        )}
                      </div>
                      <div className="text-right flex flex-col items-end gap-2">
                        {permissions.can_manage_inventory && (roleName === 'Admin' || roleName === 'Sub-Admin' || roleName === 'Owner') && (
                          <button
                            onClick={() => handleEditItem(item)}
                            className="px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center text-sm shadow-md transition"
                          >
                            <Edit2 className="w-4 h-4 mr-1" />
                            Edit
                          </button>
                        )}
                        <div>
                          {permissions.can_view_mrp && (
                            <p className="text-xl font-bold text-emerald-700">₹{Number(item.mrp || 0).toFixed(2)}</p>
                          )}
                          {permissions.can_view_cost && (
                            <p className="text-xs text-gray-500">Cost: ₹{Number(item.cost || 0).toFixed(2)}</p>
                          )}
                          {permissions.can_view_cost && permissions.can_view_mrp && (
                            <p className="text-xs font-semibold text-purple-600 mt-1">
                              Profit: ₹{(Number(item.mrp || 0) - Number(item.cost || 0)).toFixed(2)}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-3">
                      <div>
                        <p className="text-xs font-medium text-gray-600 mb-1">Stock Summary</p>
                        <div className="flex gap-3 flex-wrap">
                          <div className="flex items-center">
                            <span className="w-3 h-3 bg-emerald-500 rounded-full mr-1"></span>
                            <span className="text-sm">
                              <span className="font-bold text-emerald-700">{item.total_available}</span> Available
                            </span>
                          </div>
                          <div className="flex items-center">
                            <span className="text-sm font-semibold text-gray-700">
                              Total: {item.total_quantity}
                            </span>
                          </div>
                          {item.total_returned > 0 && (
                            <div className="flex items-center">
                              <span className="w-3 h-3 bg-blue-500 rounded-full mr-1"></span>
                              <span className="text-sm">
                                <span className="font-bold text-blue-700">{item.total_returned}</span> Returned
                              </span>
                            </div>
                          )}
                          {item.total_defective > 0 && (
                            <div className="flex items-center">
                              <span className="w-3 h-3 bg-red-500 rounded-full mr-1"></span>
                              <span className="text-sm">
                                <span className="font-bold text-red-700">{item.total_defective}</span> Defective
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div>
                      <p className="text-xs font-medium text-gray-600 mb-2">Size Breakdown (Available/Total) • 8-Digit Code</p>
                      {item.from_product_master && item.sizes.length === 0 && (
                        <p className="text-xs text-blue-600 italic">
                          This product has been registered but no stock has been received yet. Add stock via Purchase Invoice.
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {item.sizes.map((size: any, sizeIdx: number) => (
                          <div
                            key={`${size.barcode_8digit}-${sizeIdx}`}
                            className={`px-3 py-2 rounded-lg border-2 ${
                              size.returned_qty > 0
                                ? 'border-blue-400 bg-blue-50'
                                : size.defective_qty > 0
                                ? 'border-red-400 bg-red-100'
                                : size.available > 0
                                ? 'border-emerald-300 bg-emerald-50'
                                : 'border-gray-300 bg-gray-50'
                            }`}
                          >
                            <div className="flex flex-col">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-bold">{size.size_name}:</span>
                                <span className={`text-sm ${size.available > 0 ? 'text-emerald-700 font-bold' : 'text-gray-500'}`}>
                                  {size.available}/{size.total}
                                </span>
                                {size.defective_qty > 0 && (
                                  <span className="text-sm text-red-700 font-bold">
                                    ({size.defective_qty} defective)
                                  </span>
                                )}
                                {size.returned_qty > 0 && (
                                  <span className="text-sm text-blue-700 font-bold ml-1">
                                    ({size.returned_qty} returned)
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-gray-600 mt-1">
                                <span className="bg-gradient-to-r from-purple-600 to-indigo-600 text-white px-2 py-0.5 rounded font-mono font-semibold">
                                  {size.barcode_8digit}
                                </span>
                              </div>
                              {/* Invoice details per barcode */}
                              <div className="text-xs text-gray-500 mt-1 space-y-0.5">
                                {size.invoice_no && (
                                  <div className="flex items-center gap-1">
                                    <span className="text-blue-600 font-semibold">Invoice:</span>
                                    <span className="font-mono text-blue-700 font-bold">{size.invoice_no}</span>
                                    {size.vendor_invoice && (
                                      <span className="text-gray-400">({size.vendor_invoice})</span>
                                    )}
                                  </div>
                                )}
                                <div className="flex items-center gap-2">
                                  {permissions.can_view_cost && (
                                    <>
                                      <span className="text-gray-500">Cost: <span className="font-semibold text-gray-700">₹{Number(size.cost || 0).toFixed(2)}</span></span>
                                      {permissions.can_view_mrp && <span className="text-gray-400">|</span>}
                                    </>
                                  )}
                                  {permissions.can_view_mrp && (
                                    <span className="text-gray-500">MRP: <span className="font-semibold text-emerald-700">₹{Number(size.mrp || 0).toFixed(2)}</span></span>
                                  )}
                                </div>
                              </div>
                              <div className="text-xs text-gray-500 mt-0.5">
                                Floor: {size.floor_name}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}

            {groupedItems.length === 0 && (
              <div className="py-12 text-center text-gray-500">
                <Package className="w-16 h-16 mx-auto mb-4 text-gray-300" />
                <p className="text-lg">No items found</p>
                <p className="text-sm">Purchase items will appear here automatically</p>
              </div>
            )}

            {/* Server-side Pagination bar */}
            {invTotal > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-gray-200">
                <div className="flex items-center gap-3 text-sm text-gray-600">
                  <span>Rows per page:</span>
                  <select
                    value={invPerPage}
                    onChange={(e) => {
                      const newSize = Number(e.target.value);
                      setInvPerPage(newSize);
                      setInvPage(1);
                      loadInventory(1, newSize);
                    }}
                    className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm font-medium focus:ring-2 focus:ring-emerald-500"
                  >
                    {INV_PAGE_SIZE_OPTIONS.map(size => (
                      <option key={size} value={size}>{size}</option>
                    ))}
                  </select>
                  <span className="text-gray-400">|</span>
                  <span>
                    {Math.min((invPage - 1) * invPerPage + 1, invTotal)}–{Math.min(invPage * invPerPage, invTotal)} of {invTotal}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => { const p = Math.max(1, invPage - 1); setInvPage(p); loadInventory(p, invPerPage); }}
                    disabled={invPage === 1}
                    className="px-4 py-2 text-sm border-2 border-gray-200 rounded-lg disabled:opacity-40 hover:bg-gray-50 hover:border-emerald-300 transition font-medium"
                  >
                    ← Prev
                  </button>
                  <span className="text-sm font-semibold text-gray-700 px-2">Page {invPage} / {invTotalPages}</span>
                  <button
                    onClick={() => { const p = Math.min(invTotalPages, invPage + 1); setInvPage(p); loadInventory(p, invPerPage); }}
                    disabled={invPage === invTotalPages}
                    className="px-4 py-2 text-sm border-2 border-gray-200 rounded-lg disabled:opacity-40 hover:bg-gray-50 hover:border-emerald-300 transition font-medium"
                  >
                    Next →
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {selectedImage && (
        <div
          className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedImage(null)}
        >
          <div className="max-w-4xl max-h-full">
            <img
              src={selectedImage}
              alt="Product"
              className="max-w-full max-h-full object-contain rounded-lg"
            />
          </div>
        </div>
      )}

      {editingItem && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden">
            <div className="bg-gradient-to-r from-blue-600 to-indigo-600 p-6 flex justify-between items-center">
              <h3 className="text-2xl font-bold text-white">Edit Inventory Item</h3>
              <button
                onClick={() => setEditingItem(null)}
                className="text-white hover:text-gray-200"
              >
                <X className="w-8 h-8" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto max-h-[calc(90vh-180px)]">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Design Number</label>
                  <input
                    type="text"
                    value={editingItem.design_no}
                    onChange={(e) => setEditingItem({ ...editingItem, design_no: e.target.value })}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Cost per Item</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingItem.cost === 0 ? '' : editingItem.cost}
                    onChange={(e) => {
                      const val = e.target.value;
                      handleEditingItemFieldChange('cost', val === '' ? 0 : val);
                    }}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">MRP Markup %</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingItem.mrp_markup_percent === 0 ? '' : editingItem.mrp_markup_percent}
                    onChange={(e) => {
                      const val = e.target.value;
                      handleEditingItemFieldChange('mrp_markup_percent', val === '' ? 0 : val);
                    }}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">MRP</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingItem.mrp === 0 ? '' : editingItem.mrp}
                    onChange={(e) => {
                      const val = e.target.value;
                      handleEditingItemFieldChange('mrp', val === '' ? 0 : val);
                    }}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">GST Logic</label>
                  <select
                    value={editingItem.gst_logic}
                    onChange={(e) => handleEditingItemFieldChange('gst_logic', e.target.value)}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="AUTO_5_18">AUTO (5% if &lt;2500, else 18%)</option>
                    <option value="FLAT_5">FLAT 5%</option>
                  </select>
                </div>
 
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">HSN Code</label>
                  <input
                    type="text"
                    value={editingItem.hsn_code}
                    onChange={(e) => setEditingItem({ ...editingItem, hsn_code: e.target.value })}
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Product Group</label>
                  <input
                    type="text"
                    value={editingItem.product_group_name}
                    disabled
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg bg-gray-100"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Color</label>
                  <input
                    type="text"
                    value={editingItem.color_name}
                    disabled
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg bg-gray-100"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Vendor</label>
                  <input
                    type="text"
                    value={`${editingItem.vendor_name} (${editingItem.vendor_code})`}
                    disabled
                    className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg bg-gray-100"
                  />
                </div>
              </div>

              {/* Product Images (up to 3) */}
              <div className="mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Product Photos <span className="text-gray-400 font-normal">({(editingItem.images || []).length}/{MAX_PHOTOS})</span>
                </label>
                <div className="flex gap-3 items-start flex-wrap">
                  {/* Existing image thumbnails */}
                  {(editingItem.images || []).map((img, imgIdx) => (
                    <div key={imgIdx} className="relative w-28 h-28 border-2 border-gray-300 rounded-lg overflow-hidden flex items-center justify-center bg-gray-100 flex-shrink-0">
                      <img
                        src={img}
                        alt={`Product ${imgIdx + 1}`}
                        className="w-full h-full object-cover"
                        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                      />
                      <button
                        type="button"
                        onClick={() => setEditingItem({ ...editingItem, images: editingItem.images.filter((_, i) => i !== imgIdx) })}
                        className="absolute top-1 right-1 p-1 bg-white/80 rounded-full shadow hover:bg-white"
                        title="Remove photo"
                      >
                        <X className="w-4 h-4 text-gray-700" />
                      </button>
                      <span className="absolute bottom-1 left-1 bg-black/50 text-white text-xs px-1.5 py-0.5 rounded">{imgIdx + 1}</span>
                    </div>
                  ))}

                  {/* Add photo slots */}
                  {(editingItem.images || []).length < MAX_PHOTOS && (
                    <div className="flex flex-col gap-2">
                      <label className={`px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer flex items-center text-sm ${imageUploading ? 'opacity-70 pointer-events-none' : ''}`}>
                        {imageUploading ? (
                          <Loader className="w-4 h-4 mr-2 animate-spin" />
                        ) : (
                          <Upload className="w-4 h-4 mr-2" />
                        )}
                        Upload Photo
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleEditImageUpload}
                          className="hidden"
                          disabled={imageUploading}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={editCamera.openCamera}
                        disabled={imageUploading}
                        className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 flex items-center text-sm disabled:opacity-50"
                      >
                        <Upload className="w-4 h-4 mr-2" />
                        Take Photo
                      </button>
                        <p className="text-xs text-gray-500">Max 5MB per photo. Up to {MAX_PHOTOS} photos.</p>
                    </div>
                  )}
                </div>

                {/* Camera modal — always opens webcam */}
                {editCamera.cameraOpen && (
                  <CameraModal
                    videoRef={editCamera.videoRef}
                    onCapture={() => {
                      if ((editingItem?.images || []).length >= MAX_PHOTOS) {
                        setError(`You can add up to ${MAX_PHOTOS} photos only`);
                        editCamera.closeCamera();
                        return;
                      }
                      editCamera.capturePhoto((dataUrl) =>
                        setEditingItem(prev => prev ? { ...prev, images: [...(prev.images || []), dataUrl] } : null)
                      );
                    }}
                    onClose={editCamera.closeCamera}
                  />
                )}
              </div>

              <div className="mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-2">Description</label>
                <textarea
                  value={editingItem.description}
                  onChange={(e) => setEditingItem({ ...editingItem, description: e.target.value })}
                  className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  rows={3}
                />
              </div>

              <div className="mb-6">
                <h4 className="font-bold text-gray-800 mb-3">Barcode Details (Size & Floor)</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {editingItem.sizes.map((batch, idx) => (
                    <div key={idx} className="border-2 border-gray-200 rounded-lg p-3 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono font-bold bg-gray-100 px-2 py-1 rounded">
                          {batch.barcode_8digit}
                        </span>
                        <div className="flex gap-2">
                          <div className="flex flex-col items-center">
                            <label className="text-[10px] text-gray-500 font-semibold mb-0.5">Avail</label>
                            <input
                              type="number"
                              value={batch.available}
                              onChange={(e) => {
                                const updatedSizes = [...editingItem.sizes];
                                updatedSizes[idx] = { ...updatedSizes[idx], available: Number(e.target.value) };
                                setEditingItem({ ...editingItem, sizes: updatedSizes });
                              }}
                              className={`w-12 px-1 py-1 border rounded text-xs font-bold text-center ${
                                Number(batch.available) > Number(batch.total) 
                                ? 'border-red-500 text-red-700 bg-red-50' 
                                : 'border-emerald-300 text-emerald-700 bg-emerald-50'
                              }`}
                            />
                          </div>
                          <div className="flex flex-col items-center">
                            <label className="text-[10px] text-gray-500 font-semibold mb-0.5">Total</label>
                            <input
                              type="number"
                              value={batch.total}
                              onChange={(e) => {
                                const updatedSizes = [...editingItem.sizes];
                                updatedSizes[idx] = { ...updatedSizes[idx], total: Number(e.target.value) };
                                setEditingItem({ ...editingItem, sizes: updatedSizes });
                              }}
                              className={`w-12 px-1 py-1 border rounded text-xs font-bold text-center ${
                                Number(batch.available) > Number(batch.total) 
                                ? 'border-red-500 text-red-700 bg-red-50' 
                                : 'border-gray-300 text-gray-700 bg-gray-50'
                              }`}
                            />
                          </div>
                        </div>
                      </div>
                      
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-xs font-semibold text-gray-600 mb-1">Size</label>
                          <select
                            value={batch.size_id || ''}
                            onChange={(e) => {
                              const updatedSizes = [...editingItem.sizes];
                              const newSizeId = e.target.value;
                              const newSizeName = sizes.find(s => s.id === newSizeId)?.name || 'Unknown';
                              updatedSizes[idx] = { ...updatedSizes[idx], size_id: newSizeId, size_name: newSizeName };
                              setEditingItem({ ...editingItem, sizes: updatedSizes });
                            }}
                            className="w-full px-2 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 text-sm"
                          >
                            {sizes.map(s => (
                              <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-600 mb-1">Floor</label>
                          <select
                            value={batch.floor_id || ''}
                            onChange={(e) => {
                              const updatedSizes = [...editingItem.sizes];
                              updatedSizes[idx] = {
                                ...updatedSizes[idx],
                                floor_id: e.target.value,
                                floor_name: floors.find(f => f.id === e.target.value)?.name || 'Unassigned'
                              };
                              setEditingItem({ ...editingItem, sizes: updatedSizes });
                            }}
                            className="w-full px-2 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 text-sm"
                          >
                            <option value="">Unassigned</option>
                            {floors.map(floor => (
                              <option key={floor.id} value={floor.id}>{floor.name}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {error && (
                <div className="bg-red-50 text-red-600 p-4 rounded-lg mb-4 border-2 border-red-200">
                  {error}
                </div>
              )}

              {success && (
                <div className="bg-green-50 text-green-600 p-4 rounded-lg mb-4 border-2 border-green-200">
                  {success}
                </div>
              )}
            </div>

            <div className="bg-gray-50 p-6 flex justify-end gap-4">
              <button
                onClick={() => setEditingItem(null)}
                className="px-6 py-3 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEdit}
                disabled={saving}
                className="px-6 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-lg hover:from-blue-700 hover:to-indigo-700 disabled:from-gray-400 disabled:to-gray-500 flex items-center shadow-lg transition"
              >
                {saving ? (
                  <>
                    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2"></div>
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="w-5 h-5 mr-2" />
                    Save Changes
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
