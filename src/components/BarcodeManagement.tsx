import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { Barcode, Edit2, Save, X, Printer, Upload, Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { usePermissions } from '../hooks/usePermissions';

const ENABLE_BARCODE_PRINT_AUDIT_LOGS = true;

interface BarcodeBatch {
  id: string;
  barcode_alias_8digit: string;
  barcode_structured: string;
  design_no: string;
  product_group: any;
  size: any;
  color: any;
  vendor: any;
  payout_code: string | null;
  cost_actual: number;
  mrp: number;
  total_quantity: number;
  available_quantity: number;
  discount_type: string | null;
  discount_value: number | null;
  discount_start_date: string | null;
  discount_end_date: string | null;
  status: string;
}

const PAGE_SIZE_OPTIONS = [20, 50, 100, 200];

export default function BarcodeManagement() {
  const { roleName, permissions } = usePermissions();
  const isAdminOrSubAdmin = roleName === 'Admin' || roleName === 'Sub-Admin';
  const [barcodes, setBarcodes] = useState<BarcodeBatch[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<any>({});
  const [searchTerm, setSearchTerm] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [discountMasters, setDiscountMasters] = useState<any[]>([]);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(50);

  const [showPrintDialog, setShowPrintDialog] = useState(false);
  const [printBarcode, setPrintBarcode] = useState<BarcodeBatch | null>(null);
  const [printReason, setPrintReason] = useState('');
  const [printQuantity, setPrintQuantity] = useState(1);

  const [showBulkImport, setShowBulkImport] = useState(false);
  const [selectedDiscount, setSelectedDiscount] = useState('');
  const [importData, setImportData] = useState('');

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Sorting state — default: barcode number ascending so sequence is visible
  const [sortCol, setSortCol] = useState<'barcode_alias_8digit' | 'created_at'>('barcode_alias_8digit');
  const [sortAsc, setSortAsc] = useState(true);

  const totalPages = Math.max(1, Math.ceil(totalCount / rowsPerPage));

  const loadData = useCallback(async (
    page = currentPage,
    search = searchTerm,
    limit = rowsPerPage,
    col: 'barcode_alias_8digit' | 'created_at' = sortCol,
    asc = sortAsc
  ) => {
    setLoading(true);
    try {
      const from = (page - 1) * limit;
      const to = from + limit - 1;

      // The supabase shim does not support .or() — use the search param directly
      // which the inventory service handles as ILIKE on barcode + design_no
      let query = supabase
        .from('barcode_batches')
        .select(`
          *,
          product_group:product_groups(name, group_code),
          size:sizes(name, size_code),
          color:colors(name, color_code),
          vendor:vendors(name, vendor_code)
        `, { count: 'exact' })
        .range(from, to);

      // Apply search — the shim converts .ilike('barcode_alias_8digit', ...) to
      // ?search_barcode_alias_8digit=... which the backend handles with ILIKE on
      // barcode_alias_8digit, design_no, and vendor name
      if (search) {
        query = (query as any).ilike('barcode_alias_8digit', `%${search}%`);
      }

      // Apply sort — map to backend-supported sort columns
      const backendCol = col === 'barcode_alias_8digit' ? 'barcode_alias_8digit' : 'created_at';
      query = (query as any).order(backendCol, { ascending: asc });

      const { data, count, error: fetchError } = await query;
      if (fetchError) throw fetchError;

      // Normalize: ensure product_group, size, color, vendor are always proper objects
      // (TypeORM may return them as nested entities or they may need normalization)
      const normalized = (data || []).map((b: any) => ({
        ...b,
        product_group: typeof b.product_group === 'object' && b.product_group !== null
          ? b.product_group
          : { id: b.product_group_id || b.product_group, name: '', group_code: '' },
        size: typeof b.size === 'object' && b.size !== null
          ? b.size
          : { id: b.size_id || b.size, name: '', size_code: '' },
        color: typeof b.color === 'object' && b.color !== null
          ? b.color
          : { id: b.color_id || b.color, name: '', color_code: '' },
        vendor: typeof b.vendor === 'object' && b.vendor !== null
          ? b.vendor
          : { id: b.vendor_id || b.vendor, name: '', vendor_code: '' },
      }));

      setBarcodes(normalized);
      setTotalCount(count || 0);
    } catch (err) {
      console.error('Error loading barcodes:', err);
      setError('Failed to load barcode data');
    } finally {
      setLoading(false);
    }
  }, [currentPage, searchTerm, rowsPerPage, sortCol, sortAsc]);

  // Load discount masters once
  useEffect(() => {
    supabase.from('discount_masters').select('*').eq('active', true).then(({ data }: { data: any[] | null }) => {
      setDiscountMasters(data || []);
    });
  }, []);

  useEffect(() => {
    loadData(currentPage, searchTerm, rowsPerPage, sortCol, sortAsc);
  }, [currentPage, searchTerm, rowsPerPage, sortCol, sortAsc]);

  const handleSearch = () => {
    setSearchTerm(searchInput);
    setCurrentPage(1);
  };

  const handleRowsPerPageChange = (newSize: number) => {
    setRowsPerPage(newSize);
    setCurrentPage(1);
  };

  const handleSort = (col: 'barcode_alias_8digit' | 'created_at') => {
    const newAsc = col === sortCol ? !sortAsc : true;
    setSortCol(col);
    setSortAsc(newAsc);
    setCurrentPage(1);
    loadData(1, searchTerm, rowsPerPage, col, newAsc);
  };

  const SortIcon = ({ col }: { col: string }) => {
    if (sortCol !== col) return <span className="ml-1 text-gray-300">↕</span>;
    return <span className="ml-1">{sortAsc ? '↑' : '↓'}</span>;
  };

  const startEdit = (barcode: BarcodeBatch) => {
    setEditingId(barcode.id);
    setEditValues({
      payout_code: barcode.payout_code || '',
      discount_type: barcode.discount_type || '',
      discount_value: barcode.discount_value || '',
      discount_start_date: barcode.discount_start_date || '',
      discount_end_date: barcode.discount_end_date || '',
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditValues({});
  };

  const saveEdit = async (barcodeId: string) => {
    try {
      const { data: userData } = await supabase.auth.getUser();
      const { data: userRecord } = await supabase
        .from('users')
        .select('id')
        .eq('auth_user_id', userData?.user?.id)
        .maybeSingle();

      await supabase
        .from('barcode_batches')
        .update({
          payout_code: editValues.payout_code || null,
          discount_type: editValues.discount_type || null,
          discount_value: editValues.discount_value ? parseFloat(editValues.discount_value) : null,
          discount_start_date: editValues.discount_start_date || null,
          discount_end_date: editValues.discount_end_date || null,
          modified_by: userRecord?.id || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', barcodeId);

      setSuccess('Barcode updated successfully');
      setTimeout(() => setSuccess(''), 3000);
      setEditingId(null);
      loadData();
    } catch (err) {
      console.error('Error updating barcode:', err);
      setError('Failed to update barcode');
    }
  };

  const handlePrint = (barcode: BarcodeBatch) => {
    setPrintBarcode(barcode);
    setShowPrintDialog(true);
    setPrintReason('');
    setPrintQuantity(1);
  };

  const confirmPrint = async () => {
    if (!printReason.trim()) {
      setError('Please provide a reason for printing');
      return;
    }

    try {
      sessionStorage.setItem('returnTo', '#barcode-management');
    } catch {}

    const printUrl = `${window.location.origin}${window.location.pathname}#barcode-print?batch_id=${printBarcode?.id}&quantity=${printQuantity}&alias=${printBarcode?.barcode_alias_8digit}&design=${printBarcode?.design_no}&mrp=${printBarcode?.mrp}&cost_actual=${printBarcode?.cost_actual || ''}&product=${encodeURIComponent(printBarcode?.product_group?.name || '')}&group_code=${encodeURIComponent(printBarcode?.product_group?.group_code || '')}&color=${encodeURIComponent(printBarcode?.color?.name || '')}&size=${encodeURIComponent(printBarcode?.size?.name || '')}&vendor_code=${encodeURIComponent(printBarcode?.vendor?.vendor_code || '')}&discount_type=${printBarcode?.discount_type || ''}&discount_value=${printBarcode?.discount_value || ''}&auto=1`;
    window.location.assign(printUrl);
    setShowPrintDialog(false);
    setPrintBarcode(null);
    setSuccess('Print job started');
    setTimeout(() => setSuccess(''), 3000);

    if (ENABLE_BARCODE_PRINT_AUDIT_LOGS) {
      setTimeout(async () => {
        try {
          const { data: userData } = await supabase.auth.getUser();
          if (!userData?.user) return;

          const { data: userRecord } = await supabase
            .from('users')
            .select('id')
            .eq('auth_user_id', userData.user.id)
            .maybeSingle();

          const { error: logError } = await supabase
            .from('barcode_print_logs')
            .insert([{
              barcode_alias: printBarcode?.barcode_alias_8digit,
              barcode_batch_id: printBarcode?.id,
              quantity_printed: printQuantity,
              reason: printReason,
              printed_by: userRecord?.id,
            }]);

          if (logError) {
            if (logError.code === 'PGRST204') {
              await supabase.from('barcode_print_logs').insert([{
                items_printed: [{
                  barcode_alias: printBarcode?.barcode_alias_8digit,
                  barcode_batch_id: printBarcode?.id,
                  quantity_printed: printQuantity,
                  reason: printReason
                }],
                printed_by: userRecord?.id,
              }]);
            } else {
              console.error('Failed to log print action:', logError);
            }
          }
        } catch (err) {
          console.error('Error in print logging background task:', err);
        }
      }, 0);
    }
  };

  const handleBulkImport = () => {
    if (!selectedDiscount || !importData.trim()) {
      setError('Please select discount type and provide barcode data');
      return;
    }

    const discountMaster = discountMasters.find(d => d.id === selectedDiscount);
    if (!discountMaster) {
      setError('Invalid discount selection');
      return;
    }

    const barcodeList = importData.split(/[\n,]/).map(b => b.trim()).filter(b => b);
    applyBulkDiscount(barcodeList, discountMaster);
  };

  const applyBulkDiscount = async (barcodeList: string[], discountMaster: any) => {
    try {
      const { data: userData } = await supabase.auth.getUser();
      const { data: userRecord } = await supabase
        .from('users')
        .select('id')
        .eq('auth_user_id', userData?.user?.id)
        .maybeSingle();

      for (const barcode of barcodeList) {
        await supabase
          .from('barcode_batches')
          .update({
            discount_type: discountMaster.discount_type,
            discount_value: Number(discountMaster.discount_value || discountMaster.default_value),
            modified_by: userRecord?.id,
            updated_at: new Date().toISOString(),
          })
          .or(`barcode_alias_8digit.eq.${barcode},design_no.eq.${barcode}`);
      }

      setSuccess(`Bulk discount applied to ${barcodeList.length} items`);
      setTimeout(() => setSuccess(''), 3000);
      setShowBulkImport(false);
      setImportData('');
      loadData();
    } catch (err) {
      console.error('Error applying bulk discount:', err);
      setError('Failed to apply bulk discount');
    }
  };

  const calculateDiscountedPrice = (mrp: number, discountType: string | null, discountValue: number | null): number => {
    if (!discountType || !discountValue) return mrp;
    if (discountType === 'percentage') {
      return mrp - (mrp * discountValue / 100);
    } else {
      return mrp - discountValue;
    }
  };

  return (
    <div className="max-w-7xl mx-auto">
      <div className="bg-white rounded-xl shadow-lg p-8">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center">
            <Barcode className="w-8 h-8 text-blue-600 mr-3" />
            <div>
              <h2 className="text-3xl font-bold text-gray-800">Barcode Management</h2>
              <p className="text-sm text-gray-600">Manage barcodes, payout codes, and discounts</p>
            </div>
          </div>
          {isAdminOrSubAdmin && permissions.can_manage_inventory && (
            <button
              onClick={() => setShowBulkImport(true)}
              className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center"
            >
              <Upload className="w-5 h-5 mr-2" />
              Bulk Discount Import
            </button>
          )}
        </div>

        {/* Search Bar */}
        <div className="mb-6 flex gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="Search by barcode, design number, or vendor code... (press Enter)"
              className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <button
            onClick={handleSearch}
            className="px-5 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium"
          >
            Search
          </button>
          {searchTerm && (
            <button
              onClick={() => { setSearchInput(''); setSearchTerm(''); setCurrentPage(1); }}
              className="px-4 py-3 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {error && (
          <div className="bg-red-50 text-red-600 p-4 rounded-lg mb-6 flex justify-between">
            <span>{error}</span>
            <button onClick={() => setError('')}><X className="w-4 h-4" /></button>
          </div>
        )}

        {success && (
          <div className="bg-green-50 text-green-600 p-4 rounded-lg mb-6">
            {success}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th
                  className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase cursor-pointer hover:bg-gray-100 select-none"
                  onClick={() => handleSort('barcode_alias_8digit')}
                >
                  8-Digit Code <SortIcon col="barcode_alias_8digit" />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Design</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Details</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Payout Code</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Cost Price/MRP</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Discount</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Qty</th>
                <th
                  className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase cursor-pointer hover:bg-gray-100 select-none"
                  onClick={() => handleSort('created_at')}
                >
                  Added <SortIcon col="created_at" />
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center">
                    <div className="flex flex-col items-center gap-3 text-gray-400">
                      <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
                      <span>Loading barcodes...</span>
                    </div>
                  </td>
                </tr>
              ) : barcodes.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-gray-500">
                    No barcodes found
                  </td>
                </tr>
              ) : (
                barcodes.map((barcode) => (
                  <tr key={barcode.id} className="hover:bg-gray-50">
                    <td className="px-4 py-4">
                      <div className="font-mono text-lg font-bold text-blue-600">
                        {barcode.barcode_alias_8digit}
                      </div>
                      <div className="text-xs text-gray-500">{barcode.status}</div>
                    </td>
                    <td className="px-4 py-4">
                      <div className="font-medium text-gray-800">{barcode.design_no}</div>
                      <div className="text-xs text-gray-500">{barcode.vendor?.vendor_code}</div>
                    </td>
                    <td className="px-4 py-4">
                      <div className="text-sm text-gray-600">
                        {barcode.product_group?.name} | {barcode.color?.name} | {barcode.size?.name}
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      {editingId === barcode.id ? (
                        <input
                          type="text"
                          value={editValues.payout_code}
                          onChange={(e) => setEditValues({ ...editValues, payout_code: e.target.value })}
                          className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
                          placeholder="Payout code"
                        />
                      ) : (
                        <span className="text-sm">{barcode.payout_code || '-'}</span>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <div className="text-sm">
                        <div>Cost Price: ₹{barcode.cost_actual}</div>
                        <div className="text-gray-400 text-xs">MRP: ₹{barcode.mrp}</div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      {editingId === barcode.id ? (
                        <div className="space-y-2">
                          <select
                            value={editValues.discount_type}
                            onChange={(e) => setEditValues({ ...editValues, discount_type: e.target.value })}
                            className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
                          >
                            <option value="">None</option>
                            <option value="percentage">Percentage</option>
                            <option value="flat">Flat</option>
                          </select>
                          {editValues.discount_type && (
                            <>
                              <input
                                type="number"
                                step="0.01"
                                value={editValues.discount_value}
                                onChange={(e) => setEditValues({ ...editValues, discount_value: e.target.value })}
                                className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
                                placeholder="Value"
                              />
                              <input
                                type="date"
                                value={editValues.discount_start_date}
                                onChange={(e) => setEditValues({ ...editValues, discount_start_date: e.target.value })}
                                className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
                              />
                              <input
                                type="date"
                                value={editValues.discount_end_date}
                                onChange={(e) => setEditValues({ ...editValues, discount_end_date: e.target.value })}
                                className="w-full px-2 py-1 border border-gray-300 rounded text-sm"
                              />
                            </>
                          )}
                        </div>
                      ) : barcode.discount_type && barcode.discount_value ? (
                        <div className="text-sm">
                          <div className="font-medium text-green-600">
                            {barcode.discount_type === 'percentage'
                              ? `${barcode.discount_value}%`
                              : `₹${barcode.discount_value}`}
                          </div>
                          <div className="text-xs text-gray-500">
                            Final: ₹{calculateDiscountedPrice(barcode.mrp, barcode.discount_type, barcode.discount_value).toFixed(2)}
                          </div>
                        </div>
                      ) : (
                        <span className="text-sm text-gray-400">No discount</span>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <div className="text-sm">
                        <div>Total: {barcode.total_quantity}</div>
                        <div className="text-green-600">Avail: {barcode.available_quantity}</div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      {editingId === barcode.id ? (
                        <div className="flex gap-2">
                          <button
                            onClick={() => saveEdit(barcode.id)}
                            className="p-2 bg-green-600 text-white rounded hover:bg-green-700"
                          >
                            <Save className="w-4 h-4" />
                          </button>
                          <button
                            onClick={cancelEdit}
                            className="p-2 bg-gray-600 text-white rounded hover:bg-gray-700"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex gap-2">
                          {isAdminOrSubAdmin && permissions.can_manage_inventory && (
                            <button
                              onClick={() => startEdit(barcode)}
                              className="p-2 bg-blue-600 text-white rounded hover:bg-blue-700"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => handlePrint(barcode)}
                            className="p-2 bg-green-600 text-white rounded hover:bg-green-700"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        {!loading && (
          <div className="flex items-center justify-between mt-6 pt-4 border-t border-gray-200">
            <div className="flex items-center gap-3 text-sm text-gray-600">
              <span>Rows per page:</span>
              <select
                value={rowsPerPage}
                onChange={(e) => handleRowsPerPageChange(Number(e.target.value))}
                className="px-3 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm font-medium"
              >
                {PAGE_SIZE_OPTIONS.map(size => (
                  <option key={size} value={size}>{size}</option>
                ))}
              </select>
              <span className="text-gray-400">|</span>
              <span>
                {totalCount === 0 ? 'No records' : `${((currentPage - 1) * rowsPerPage) + 1}–${Math.min(currentPage * rowsPerPage, totalCount)} of ${totalCount.toLocaleString()} records`}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={() => setCurrentPage(1)}
                disabled={currentPage === 1}
                className="px-2 py-1.5 rounded border border-gray-300 text-sm text-gray-600 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                «
              </button>
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="p-1.5 rounded border border-gray-300 text-gray-600 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              {/* Page number buttons */}
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let page: number;
                if (totalPages <= 5) {
                  page = i + 1;
                } else if (currentPage <= 3) {
                  page = i + 1;
                } else if (currentPage >= totalPages - 2) {
                  page = totalPages - 4 + i;
                } else {
                  page = currentPage - 2 + i;
                }
                return (
                  <button
                    key={page}
                    onClick={() => setCurrentPage(page)}
                    className={`px-3 py-1.5 rounded border text-sm font-medium transition-colors ${
                      page === currentPage
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-gray-300 text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    {page}
                  </button>
                );
              })}

              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="p-1.5 rounded border border-gray-300 text-gray-600 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => setCurrentPage(totalPages)}
                disabled={currentPage === totalPages}
                className="px-2 py-1.5 rounded border border-gray-300 text-sm text-gray-600 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                »
              </button>
            </div>
          </div>
        )}
      </div>

      {showPrintDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-8 max-w-md w-full">
            <h3 className="text-2xl font-bold text-gray-800 mb-4">Print Barcode</h3>
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Barcode: {printBarcode?.barcode_alias_8digit}
              </label>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Design: {printBarcode?.design_no}
              </label>
            </div>
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Quantity <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                min="1"
                value={printQuantity === 0 ? '' : printQuantity}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '') {
                    setPrintQuantity(0);
                  } else {
                    setPrintQuantity(parseInt(val) || 1);
                  }
                }}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg"
              />
            </div>
            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Reason for Printing <span className="text-red-500">*</span>
              </label>
              <textarea
                value={printReason}
                onChange={(e) => setPrintReason(e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg"
                rows={3}
                placeholder="e.g., Initial print, Replacement, Restock"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowPrintDialog(false)}
                className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
              >
                Cancel
              </button>
              <button
                onClick={confirmPrint}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                Print
              </button>
            </div>
          </div>
        </div>
      )}

      {showBulkImport && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-8 max-w-2xl w-full">
            <h3 className="text-2xl font-bold text-gray-800 mb-4">Bulk Discount Import</h3>
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Select Discount Type <span className="text-red-500">*</span>
              </label>
              <select
                value={selectedDiscount}
                onChange={(e) => setSelectedDiscount(e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg"
              >
                <option value="">Select discount master</option>
                {discountMasters.map(dm => (
                  <option key={dm.id} value={dm.id}>
                    {dm.flag_name} ({dm.discount_type === 'percentage' 
                      ? `${Number(dm.discount_value || dm.default_value)}%` 
                      : `₹${Number(dm.discount_value || dm.default_value)}`})
                  </option>
                ))}
              </select>
            </div>
            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Enter Barcodes or Design Numbers <span className="text-red-500">*</span>
              </label>
              <textarea
                value={importData}
                onChange={(e) => setImportData(e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg font-mono text-sm"
                rows={10}
                placeholder={"Enter barcodes (8-digit) or design numbers, one per line or comma-separated\nExample:\n00001234\n00001235\nDN458"}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowBulkImport(false)}
                className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
              >
                Cancel
              </button>
              <button
                onClick={handleBulkImport}
                className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
              >
                Apply Discount
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
