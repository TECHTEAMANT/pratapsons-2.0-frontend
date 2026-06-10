import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { Users, TrendingUp, DollarSign, Package, Download } from 'lucide-react';
import { reportsApi } from '../lib/api';

interface SalesmanSales {
  salesman_id: string;
  salesman_name?: string;
  salesman_code?: string;
  total_sales: number;
  items_sold: number;
  invoice_count: number;
  total_returns: number;
  return_items_count: number;
  net_sales: number;
  net_items: number;
}

export default function SalesmanReport() {
  const [salesData, setSalesData] = useState<SalesmanSales[]>([]);
  const [loading, setLoading] = useState(true);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    const today = new Date();
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    setStartDate(firstDay.toISOString().split('T')[0]);
    setEndDate(today.toISOString().split('T')[0]);
  }, []);

  useEffect(() => {
    if (startDate && endDate) {
      loadSalesmanData();
    }
  }, [startDate, endDate]);

  const loadSalesmanData = async () => {
    setLoading(true);
    try {
      const response = await reportsApi.salesman({ start_date: startDate, end_date: endDate });
      if (response.success && response.data) {
        const salesmenRes = await supabase.from('salesmen').select('id, name, salesman_code');
        const salesmenMap = new Map<string, { id: string; name: string; salesman_code: string }>(
          salesmenRes.data?.map((s: { id: string; name: string; salesman_code: string }) => [s.id, s]) || []
        );

        const enrichedData = response.data.map((item: any) => ({
          ...item,
          total_sales: Number(item.total_sales || 0),
          total_returns: Number(item.total_returns || 0),
          net_sales: Number(item.net_sales || 0),
          items_sold: Number(item.items_sold || 0),
          return_items_count: Number(item.return_items_count || 0),
          net_items: Number(item.net_items || 0),
          invoice_count: Number(item.invoice_count || 0),
          salesman_name: salesmenMap.get(item.salesman_id)?.name || 'Unknown',
          salesman_code: salesmenMap.get(item.salesman_id)?.salesman_code || 'N/A'
        }));

        setSalesData(enrichedData);
      }
    } catch (err: any) {
      console.error('Error loading salesman data:', err);
    } finally {
      setLoading(false);
    }
  };

  const totalSales = salesData.reduce((sum, s) => sum + s.total_sales, 0);
  const totalReturns = salesData.reduce((sum, s) => sum + s.total_returns, 0);
  const netTotal = totalSales - totalReturns;

  const exportToCSV = () => {
    const headers = ['Salesman Code', 'Salesman Name', 'Total Invoices', 'Items Sold', 'Total Sales (₹)', 'Returns (₹)', 'Return Items', 'Net Sales (₹)', 'Net Items'];
    const rows = salesData.map(s => [
      s.salesman_code,
      s.salesman_name,
      s.invoice_count,
      s.items_sold,
      s.total_sales.toFixed(2),
      s.total_returns.toFixed(2),
      s.return_items_count,
      s.net_sales.toFixed(2),
      s.net_items
    ]);
    // Add totals row
    rows.push([
      'TOTAL', '',
      salesData.reduce((sum, s) => sum + s.invoice_count, 0),
      salesData.reduce((sum, s) => sum + s.items_sold, 0),
      totalSales.toFixed(2),
      totalReturns.toFixed(2),
      salesData.reduce((sum, s) => sum + s.return_items_count, 0),
      netTotal.toFixed(2),
      salesData.reduce((sum, s) => sum + s.net_items, 0)
    ]);
    const csvContent = [headers, ...rows]
      .map(row => row.map((v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `salesman-report-${startDate}-to-${endDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center">
          <Users className="w-8 h-8 text-blue-600 mr-3" />
          <div>
            <h1 className="text-3xl font-bold text-gray-800">Salesman-Wise Sales Report</h1>
            <p className="text-sm text-gray-600">Sales and returns by salesman</p>
          </div>
        </div>
        {salesData.length > 0 && (
          <button
            onClick={exportToCSV}
            className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-semibold rounded-lg shadow transition"
          >
            <Download className="w-4 h-4" />
            Export to CSV
          </button>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-lg p-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <div className="bg-gradient-to-br from-green-50 to-emerald-100 border-2 border-green-200 rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 font-medium">Total Sales</p>
                <p className="text-2xl font-bold text-green-700">₹{totalSales.toFixed(2)}</p>
              </div>
              <DollarSign className="w-10 h-10 text-green-600" />
            </div>
          </div>

          <div className="bg-gradient-to-br from-red-50 to-rose-100 border-2 border-red-200 rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 font-medium">Total Returns</p>
                <p className="text-2xl font-bold text-red-700">₹{totalReturns.toFixed(2)}</p>
              </div>
              <TrendingUp className="w-10 h-10 text-red-600 transform rotate-180" />
            </div>
          </div>

          <div className="bg-gradient-to-br from-blue-50 to-indigo-100 border-2 border-blue-200 rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 font-medium">Net Sales</p>
                <p className="text-2xl font-bold text-blue-700">₹{netTotal.toFixed(2)}</p>
              </div>
              <Package className="w-10 h-10 text-blue-600" />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-gray-100">
                  <th className="border-2 border-gray-300 px-4 py-3 text-left">Salesman Code</th>
                  <th className="border-2 border-gray-300 px-4 py-3 text-left">Salesman Name</th>
                  <th className="border-2 border-gray-300 px-4 py-3 text-right">Total Invoices</th>
                  <th className="border-2 border-gray-300 px-4 py-3 text-right">Items Sold</th>
                  <th className="border-2 border-gray-300 px-4 py-3 text-right">Total Sales (₹)</th>
                  <th className="border-2 border-gray-300 px-4 py-3 text-right">Returns (₹)</th>
                  <th className="border-2 border-gray-300 px-4 py-3 text-right">Return Items</th>
                  <th className="border-2 border-gray-300 px-4 py-3 text-right font-bold">Net Sales (₹)</th>
                </tr>
              </thead>
              <tbody>
                {salesData.map((salesman, idx) => (
                  <tr key={idx} className="hover:bg-gray-50">
                    <td className="border-2 border-gray-300 px-4 py-3">{salesman.salesman_code}</td>
                    <td className="border-2 border-gray-300 px-4 py-3 font-medium">{salesman.salesman_name}</td>
                    <td className="border-2 border-gray-300 px-4 py-3 text-right">{salesman.invoice_count}</td>
                    <td className="border-2 border-gray-300 px-4 py-3 text-right">{salesman.items_sold}</td>
                    <td className="border-2 border-gray-300 px-4 py-3 text-right text-green-700 font-semibold">
                      {salesman.total_sales.toFixed(2)}
                    </td>
                    <td className="border-2 border-gray-300 px-4 py-3 text-right text-red-700">
                      {salesman.total_returns.toFixed(2)}
                    </td>
                    <td className="border-2 border-gray-300 px-4 py-3 text-right text-red-700">
                      {salesman.return_items_count}
                    </td>
                    <td className="border-2 border-gray-300 px-4 py-3 text-right font-bold text-blue-700">
                      {salesman.net_sales.toFixed(2)}
                    </td>
                  </tr>
                ))}
                {salesData.length === 0 && (
                  <tr>
                    <td colSpan={8} className="border-2 border-gray-300 px-4 py-8 text-center text-gray-500">
                      No sales data found for the selected period
                    </td>
                  </tr>
                )}
              </tbody>
              {salesData.length > 0 && (
                <tfoot>
                  <tr className="bg-gray-200 font-bold">
                    <td colSpan={2} className="border-2 border-gray-300 px-4 py-3 text-right">TOTAL:</td>
                    <td className="border-2 border-gray-300 px-4 py-3 text-right">
                      {salesData.reduce((sum, s) => sum + s.invoice_count, 0)}
                    </td>
                    <td className="border-2 border-gray-300 px-4 py-3 text-right">
                      {salesData.reduce((sum, s) => sum + s.items_sold, 0)}
                    </td>
                    <td className="border-2 border-gray-300 px-4 py-3 text-right text-green-700">
                      {totalSales.toFixed(2)}
                    </td>
                    <td className="border-2 border-gray-300 px-4 py-3 text-right text-red-700">
                      {totalReturns.toFixed(2)}
                    </td>
                    <td className="border-2 border-gray-300 px-4 py-3 text-right text-red-700">
                      {salesData.reduce((sum, s) => sum + s.return_items_count, 0)}
                    </td>
                    <td className="border-2 border-gray-300 px-4 py-3 text-right text-blue-700">
                      {netTotal.toFixed(2)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        ) }
      </div>
    </div>
  );
}
