import { useState } from 'react';
import { usePendingDeliveries, useDeliveredItems, useMarkAsDelivered, useMarkForAlteration, PendingDeliveryItem } from '../hooks/usePendingDeliveryHooks';
import { Package, Truck, CheckCircle, Printer, AlertCircle, X } from 'lucide-react';
import SalesInvoicePDF from './SalesInvoicePDF';

// interface PendingDeliveryItem removed and imported instead

export default function PendingDeliveries() {
  const { data: pendingItems = [], isLoading: isLoadingPending } = usePendingDeliveries();
  const { data: deliveredItems = [], isLoading: isLoadingDelivered } = useDeliveredItems();
  const markAsDeliveredMutation = useMarkAsDelivered();
  const markForAlterationMutation = useMarkForAlteration();

  const [activeTab, setActiveTab] = useState<'pending' | 'delivered'>('pending');
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [filterCustomer, setFilterCustomer] = useState('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);

  const markAsDelivered = async (itemIds: string[]) => {
    if (itemIds.length === 0) {
      setError('Please select items to mark as delivered');
      return;
    }

    const restrictedItems = pendingItems.filter(item => 
      itemIds.includes(item.id) && item.amount_pending > 0
    );

    if (restrictedItems.length > 0) {
      const invoiceNumbers = Array.from(new Set(restrictedItems.map(i => i.invoice_number))).join(', ');
      setError(`Cannot deliver items from invoices with pending balances: ${invoiceNumbers}. Please clear the payments first.`);
      return;
    }

    setError('');
    try {
      await markAsDeliveredMutation.mutateAsync(itemIds);
      setSelectedItems(new Set());
      setActiveTab('delivered');
      setSuccess(`${itemIds.length} item(s) marked as delivered successfully!`);
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      console.error('Error marking items as delivered:', err);
      setError(err.message || 'Failed to update delivery status');
    }
  };

  const markForAlteration = async (itemIds: string[]) => {
    if (itemIds.length === 0) return;
    
    setError('');
    try {
      await markForAlterationMutation.mutateAsync(itemIds);
      setSelectedItems(new Set());
      setActiveTab('pending');
      setSuccess(`${itemIds.length} item(s) moved to Pending for Alteration/Fitting`);
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      console.error('Error marking items for alteration:', err);
      setError(err.message || 'Failed to update delivery status');
    }
  };

  const toggleSelectItem = (itemId: string) => {
    const newSelected = new Set(selectedItems);
    if (newSelected.has(itemId)) {
      newSelected.delete(itemId);
    } else {
      newSelected.add(itemId);
    }
    setSelectedItems(newSelected);
  };

  const selectAllForCustomer = (customerMobile: string) => {
    const customerItems = pendingItems
      .filter(item => item.customer_mobile === customerMobile)
      .map(item => item.id);
    setSelectedItems(new Set(customerItems));
  };

  const generateFinishingSlip = () => {
    const selectedItemsData = pendingItems.filter(item => selectedItems.has(item.id));

    if (selectedItemsData.length === 0) {
      setError('Please select items to generate delivery slip');
      return;
    }

    const groupedByInvoice = selectedItemsData.reduce((acc, item) => {
      if (!acc[item.invoice_number]) {
        acc[item.invoice_number] = {
          invoice_number: item.invoice_number,
          invoice_date: item.invoice_date,
          customer_name: item.customer_name,
          customer_mobile: item.customer_mobile,
          items: [],
        };
      }
      acc[item.invoice_number].items.push(item);
      return acc;
    }, {} as any);

    const printContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Finishing Slip</title>
        <style>
          @page {
            size: 8.27in 5.83in;
            margin: 0;
          }
          body { 
            font-family: Arial, sans-serif; 
            margin: 0;
            padding: 24mm 0.5in 30mm 0.5in;
            color: #000;
            background: #fff;
            box-sizing: border-box;
            width: 8.27in;
            height: 5.83in;
            position: relative;
            display: flex;
            flex-direction: column;
          }
          .title { 
            text-align: center; 
            font-size: 16pt; 
            font-weight: bold; 
            margin-bottom: 5px;
            text-transform: uppercase;
            border-bottom: 2px solid #000;
          }
          .header-ids {
            display: flex;
            justify-content: flex-end;
            gap: 15px;
            font-size: 8pt;
            font-weight: bold;
            margin-bottom: 5px;
          }
          .meta-row { 
            display: flex; 
            justify-content: space-between; 
            margin-bottom: 5px; 
            font-size: 10pt;
            font-weight: bold;
          }
          .info-line { 
            margin-bottom: 8px; 
            font-size: 10pt;
            border-bottom: 1px solid #ccc;
            padding-bottom: 1px;
          }
          .info-label { font-weight: bold; }
          
          table { width: 100%; border-collapse: collapse; margin-top: 5px; font-size: 9pt; }
          th, td { border: 1px solid #000; padding: 3px 5px; text-align: left; }
          th { background-color: #f0f0f0; font-weight: bold; }
          
          .balance-row { 
            display: flex; 
            justify-content: space-between; 
            margin-top: 10px; 
            font-size: 11pt; 
            font-weight: bold;
            border-top: 1px solid #000;
            padding-top: 3px;
          }
          .delivery-note { font-weight: bold; margin-top: 5px; font-size: 10pt; }
          
          .terms { 
            font-size: 8pt; 
            color: #333; 
            margin-top: 10px; 
            border-top: 1px solid #ccc; 
            padding-top: 3px; 
          }
          .terms-title { font-weight: bold; margin-bottom: 1px; text-decoration: underline; font-size: 8pt; }
          .terms-list { 
            display: flex; 
            flex-wrap: wrap; 
            gap: 2px 10px; 
            margin: 0; 
            padding: 0; 
            list-style: none; 
          }
          .terms-list li { font-size: 7.5pt; }
          .terms-list li::before { content: "• "; font-weight: bold; }

          .footer-auth {
            margin-top: auto;
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            padding-bottom: 5px;
          }
          .auth-sig {
            text-align: right;
            width: 2.5in;
          }
          .auth-sig p { margin: 0; font-size: 8pt; font-weight: bold; }
          .sig-line {
            border-top: 1px solid #000;
            margin-top: 30px;
            text-align: center;
            font-size: 8pt;
          }

          .address-bar {
            border-top: 1px solid #000;
            padding-top: 3px;
            text-align: center;
            font-size: 8pt;
            font-weight: bold;
            margin-top: 5px;
          }

          @media print {
            body { -webkit-print-color-adjust: exact; }
          }
        </style>
      </head>
      <body>
        <div class="header-ids">
          <span>GSTIN: 08AAHCJ1262F1ZQ</span>
          <span>CIN: U47820RJ2025PTC108418</span>
        </div>
        <div class="title">Finishing Slip</div>
        
        ${Object.values(groupedByInvoice).map((inv: any) => `
          <div class="meta-row">
            <div><span class="info-label">No.</span> ${inv.invoice_number}</div>
            <div><span class="info-label">Date:</span> ${new Date().toLocaleDateString('en-GB')}</div>
          </div>
          
          <div class="info-line">
            <span class="info-label">Received From:</span> ${inv.customer_name} (${inv.customer_mobile})
          </div>
          
          <div class="info-line">
            <span class="info-label">Following Items:</span>
          </div>

          <table>
            <thead>
              <tr>
                <th style="width: 30px">Sr.</th>
                <th>Barcode</th>
                <th>Design No.</th>
                <th>Description</th>
                <th style="text-align: right">Price</th>
                <th style="text-align: center">Expected Delivery</th>
              </tr>
            </thead>
            <tbody>
              ${inv.items.map((item: any, idx: number) => `
                <tr>
                  <td>${idx + 1}</td>
                  <td style="font-family: monospace">${item.barcode_8digit}</td>
                  <td>${item.design_no}</td>
                  <td>${item.product_description}</td>
                  <td style="text-align: right">₹${item.selling_price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                  <td style="text-align: center">${item.expected_delivery_date ? new Date(item.expected_delivery_date).toLocaleDateString('en-GB') : '-'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>

          <div class="balance-row">
            <div>Balance Amount: ₹${inv.items[0].amount_pending.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
            <div>Delivery Date: ${inv.items[0].expected_delivery_date ? new Date(inv.items[0].expected_delivery_date).toLocaleDateString('en-GB') : '________________'}</div>
          </div>
        `).join('')}

        <div class="delivery-note">Note: Delivery after 4.00 p.m</div>

        <div class="terms">
          <div class="terms-title">Terms & Conditions</div>
          <ul class="terms-list">
            <li>Goods once sold will not be taken back</li>
            <li>No guarantee for colour and jari</li>
            <li>Dry clean only</li>
            <li>E. & O.E.</li>
            <li>Trials are a must for accurate fittings</li>
            <li>No exchange</li>
            <li>Subject to Jaipur Jurisdiction</li>
            <li>Valid Till 60 Days</li>
          </ul>
        </div>

        <div class="footer-auth">
          <div style="font-size: 9pt; font-weight: bold;">
            Customer's Signature: ________________
          </div>
          <div class="auth-sig">
            <p>FOR PRATAPSONS HERITAGE 1954</p>
            <div class="sig-line">Authorized Signatory</div>
          </div>
        </div>

        <div class="address-bar">
          Showroom: J-54 Krishna Marg, Prithvi Raj Road, Jaipur-302001 | Contact: 90018-02294
        </div>
      </body>
      </html>
    `;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.write(printContent);
      doc.close();
      
      // Wait for content to load and styles to apply
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        // Remove iframe after print dialog is closed
        setTimeout(() => {
          document.body.removeChild(iframe);
        }, 1000);
      }, 500);
    }
  };

  const currentItems = activeTab === 'pending' ? pendingItems : deliveredItems;

  const filteredItems = filterCustomer
    ? currentItems.filter(item =>
        item.customer_mobile.includes(filterCustomer) ||
        item.customer_name.toLowerCase().includes(filterCustomer.toLowerCase())
      )
    : currentItems;

  const groupedByCustomer = filteredItems.reduce((acc, item) => {
    const key = `${item.customer_mobile}-${item.customer_name}`;
    if (!acc[key]) {
      acc[key] = {
        customer_mobile: item.customer_mobile,
        customer_name: item.customer_name,
        items: [],
        total_pending_amount: 0,
        invoices: new Set(),
        processedInvoices: new Set(),
      };
    }
    acc[key].items.push(item);
    acc[key].invoices.add(item.invoice_number);
    
    // Sum unique invoice pending amounts
    if (!acc[key].processedInvoices.has(item.invoice_number)) {
      acc[key].total_pending_amount += Number(item.amount_pending) || 0;
      acc[key].processedInvoices.add(item.invoice_number);
    }
    return acc;
  }, {} as any);

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center">
          <Package className="w-8 h-8 text-orange-600 mr-3" />
          <div>
            <h2 className="text-3xl font-bold text-gray-800">Delivery Management</h2>
            <p className="text-sm text-gray-600">Track pending and completed deliveries</p>
          </div>
        </div>
        {selectedItems.size > 0 && (
          <div className="flex gap-2">
            {activeTab === 'pending' ? (
              <>
                <button
                  onClick={generateFinishingSlip}
                  className="px-6 py-2 bg-gradient-to-r from-blue-600 to-cyan-600 text-white rounded-lg hover:from-blue-700 hover:to-cyan-700 flex items-center shadow-md"
                >
                  <Printer className="w-5 h-5 mr-2" />
                  Print Finishing Slip
                </button>
                <button
                  onClick={() => markAsDelivered(Array.from(selectedItems))}
                  disabled={markAsDeliveredMutation.isPending}
                  className="px-6 py-2 bg-gradient-to-r from-green-600 to-emerald-600 text-white rounded-lg hover:from-green-700 hover:to-emerald-700 flex items-center shadow-md disabled:from-gray-400 disabled:to-gray-500"
                >
                  <CheckCircle className="w-5 h-5 mr-2" />
                  Mark Delivered ({selectedItems.size})
                </button>
              </>
            ) : (
              <button
                onClick={() => markForAlteration(Array.from(selectedItems))}
                disabled={markForAlterationMutation.isPending}
                className="px-6 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-lg hover:from-blue-700 hover:to-indigo-700 flex items-center shadow-md disabled:from-gray-400 disabled:to-gray-500"
              >
                <AlertCircle className="w-5 h-5 mr-2" />
                Send to Alteration ({selectedItems.size})
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="bg-gradient-to-r from-red-50 to-red-100 border-2 border-red-300 text-red-700 p-3 rounded-lg mb-4">
          {error}
        </div>
      )}

      {success && (
        <div className="bg-gradient-to-r from-green-50 to-green-100 border-2 border-green-300 text-green-700 p-3 rounded-lg mb-4">
          {success}
        </div>
      )}

      <div className="bg-white rounded-lg shadow-md mb-6">
        <div className="flex border-b-2 border-gray-200">
          <button
            onClick={() => {
              setActiveTab('pending');
              setSelectedItems(new Set());
              setFilterCustomer('');
            }}
            className={`flex-1 px-6 py-4 text-sm font-semibold transition-colors flex items-center justify-center gap-2 ${
              activeTab === 'pending'
                ? 'text-orange-600 border-b-4 border-orange-600 bg-orange-50'
                : 'text-gray-600 hover:text-orange-600 hover:bg-gray-50'
            }`}
          >
            <AlertCircle className="w-5 h-5" />
            Pending Deliveries
            {pendingItems.length > 0 && (
              <span className="bg-orange-600 text-white px-2 py-1 rounded-full text-xs">
                {pendingItems.length}
              </span>
            )}
          </button>
          <button
            onClick={() => {
              setActiveTab('delivered');
              setSelectedItems(new Set());
              setFilterCustomer('');
            }}
            className={`flex-1 px-6 py-4 text-sm font-semibold transition-colors flex items-center justify-center gap-2 ${
              activeTab === 'delivered'
                ? 'text-green-600 border-b-4 border-green-600 bg-green-50'
                : 'text-gray-600 hover:text-green-600 hover:bg-gray-50'
            }`}
          >
            <CheckCircle className="w-5 h-5" />
            Delivered Items
            {deliveredItems.length > 0 && (
              <span className="bg-green-600 text-white px-2 py-1 rounded-full text-xs">
                {deliveredItems.length}
              </span>
            )}
          </button>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-md p-6 mb-6">
        <input
          type="text"
          value={filterCustomer}
          onChange={(e) => setFilterCustomer(e.target.value)}
          placeholder="Search by customer mobile or name..."
          className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500"
        />
      </div>

      {(isLoadingPending || isLoadingDelivered) && (
        <div className="text-center py-12">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-orange-600"></div>
          <p className="mt-4 text-gray-600">Loading deliveries...</p>
        </div>
      )}

      {!(isLoadingPending || isLoadingDelivered) && filteredItems.length === 0 && (
        <div className="bg-white rounded-lg shadow-md p-12 text-center">
          {activeTab === 'pending' ? (
            <>
              <Truck className="w-16 h-16 mx-auto mb-4 text-gray-300" />
              <p className="text-lg text-gray-600">No pending deliveries</p>
              <p className="text-sm text-gray-500">All items have been delivered</p>
            </>
          ) : (
            <>
              <CheckCircle className="w-16 h-16 mx-auto mb-4 text-gray-300" />
              <p className="text-lg text-gray-600">No delivered items yet</p>
              <p className="text-sm text-gray-500">Delivered items will appear here</p>
            </>
          )}
        </div>
      )}

      {!(isLoadingPending || isLoadingDelivered) && filteredItems.length > 0 && (
        <div className="space-y-6">
          {Object.values(groupedByCustomer).map((group: any) => (
            <div key={group.customer_mobile} className="bg-white rounded-lg shadow-md overflow-hidden">
              <div className={`bg-gradient-to-r ${
                activeTab === 'pending'
                  ? 'from-orange-500 to-red-500'
                  : 'from-green-500 to-emerald-500'
              } p-4 flex justify-between items-center`}>
                <div className="text-white">
                  <p className="font-bold text-lg">{group.customer_name}</p>
                  <p className="text-sm">{group.customer_mobile}</p>
                  <p className="text-xs mt-1">
                    {group.items.length} {activeTab === 'pending' ? 'pending' : 'delivered'} item(s) from {Array.from(group.invoices).length} invoice(s)
                  </p>
                </div>
                <div className="text-right">
                  {group.total_pending_amount > 0 && activeTab === 'pending' && (
                    <div className="bg-red-700 text-white px-4 py-2 rounded-lg">
                      <p className="text-xs">Pending Payment</p>
                      <p className="text-lg font-bold">₹{group.total_pending_amount.toFixed(2)}</p>
                    </div>
                  )}
                  <button
                    onClick={() => selectAllForCustomer(group.customer_mobile)}
                    className={`mt-2 px-4 py-1 bg-white rounded text-sm hover:opacity-90 ${
                      activeTab === 'pending' ? 'text-orange-600' : 'text-green-600'
                    }`}
                  >
                    Select All
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gray-100">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Select</th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Invoice</th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Invoice Date</th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Barcode</th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Design</th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Description</th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Price</th>
                      {activeTab === 'pending' ? (
                        <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Expected Delivery</th>
                      ) : (
                        <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Delivered On</th>
                      )}
                      <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Payment</th>
                      <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase font-black">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {group.items.map((item: PendingDeliveryItem) => (
                      <tr key={item.id} className={`${
                        activeTab === 'pending' ? 'hover:bg-orange-50' : 'hover:bg-green-50'
                      }`}>
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={selectedItems.has(item.id)}
                            onChange={() => toggleSelectItem(item.id)}
                            className={`w-5 h-5 border-gray-300 rounded cursor-pointer ${
                              activeTab === 'pending' ? 'text-orange-600 focus:ring-orange-500' : 'text-green-600 focus:ring-green-500'
                            }`}
                          />
                        </td>
                        <td className="px-4 py-3 font-semibold text-sm">{item.invoice_number}</td>
                        <td className="px-4 py-3 text-sm">{new Date(item.invoice_date).toLocaleDateString()}</td>
                        <td className="px-4 py-3">
                          <span className={`bg-gradient-to-r ${
                            activeTab === 'pending'
                              ? 'from-orange-600 to-red-600'
                              : 'from-green-600 to-emerald-600'
                          } text-white px-2 py-1 rounded font-mono text-xs`}>
                            {item.barcode_8digit}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-semibold text-sm">{item.design_no}</td>
                        <td className="px-4 py-3 text-sm">{item.product_description}</td>
                        <td className="px-4 py-3 text-right font-semibold">₹{item.selling_price.toFixed(2)}</td>
                        <td className="px-4 py-3 text-center">
                          {activeTab === 'pending' ? (
                            item.expected_delivery_date ? (
                              <div className="flex flex-col items-center">
                                <span className="bg-blue-100 text-blue-800 px-2 py-1 rounded text-xs font-bold">
                                  {new Date(item.expected_delivery_date).toLocaleDateString('en-GB')}
                                </span>
                                <span className="text-[10px] text-gray-500 mt-0.5">Expected</span>
                              </div>
                            ) : (
                              <span className="text-gray-400 text-xs italic">Not set</span>
                            )
                          ) : (
                            item.delivery_date && (
                              <span className="bg-green-100 text-green-800 px-2 py-1 rounded text-xs font-semibold">
                                {new Date(item.delivery_date).toLocaleDateString()}
                              </span>
                            )
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {item.payment_status === 'paid' ? (
                            <span className="bg-green-100 text-green-800 px-2 py-1 rounded text-xs font-semibold">Paid</span>
                          ) : item.payment_status === 'partial' ? (
                            <span className="bg-yellow-100 text-yellow-800 px-2 py-1 rounded text-xs font-semibold">Partial</span>
                          ) : (
                            <span className="bg-red-100 text-red-800 px-2 py-1 rounded text-xs font-semibold">Pending</span>
                          )}
                         </td>
                        <td className="px-4 py-3 text-center">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => setSelectedInvoiceId(item.invoice_id)}
                              className="text-blue-600 hover:text-blue-800 p-1 bg-blue-50 rounded"
                              title="Print Invoice"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            {activeTab === 'delivered' && (
                              <button
                                onClick={() => markForAlteration([item.id])}
                                className="text-orange-600 hover:text-orange-800 p-1 bg-orange-50 rounded"
                                title="Send for Alteration"
                              >
                                <AlertCircle className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedInvoiceId && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-5xl w-full h-[95vh] relative flex flex-col overflow-hidden">
            <button
              onClick={() => setSelectedInvoiceId(null)}
              className="absolute top-4 right-4 p-2 bg-gray-100 hover:bg-gray-200 rounded-full transition-colors z-10"
            >
              <X className="w-5 h-5 text-gray-600" />
            </button>
            <div className="flex-1 overflow-y-auto">
              <SalesInvoicePDF
                invoiceId={selectedInvoiceId}
                onClose={() => setSelectedInvoiceId(null)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
