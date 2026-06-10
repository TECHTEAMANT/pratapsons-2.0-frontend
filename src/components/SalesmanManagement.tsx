import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { Plus, Edit2, Save, X, Loader, Search } from 'lucide-react';

export default function SalesmanManagement() {
  const [salesmen, setSalesmen] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState<any>({});
  const [showAddForm, setShowAddForm] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedNames, setDebouncedNames] = useState({ firstName: '', lastName: '' });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedNames({
        firstName: formData.firstName || '',
        lastName: formData.lastName || ''
      });
    }, 500);
    return () => clearTimeout(timer);
  }, [formData.firstName, formData.lastName]);

  useEffect(() => {
    if (showAddForm && debouncedNames.firstName && debouncedNames.lastName) {
      (async () => {
        const code = await generateSalesmanCode(debouncedNames.firstName, debouncedNames.lastName);
        setFormData((prev: any) => ({ ...prev, salesman_code: code }));
      })();
    } else if (showAddForm && (!debouncedNames.firstName || !debouncedNames.lastName)) {
      setFormData((prev: any) => ({ ...prev, salesman_code: '' }));
    }
  }, [debouncedNames, showAddForm]);

  useEffect(() => {
    loadSalesmen();
  }, []);

  const loadSalesmen = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('salesmen')
        .select('*')
        .order('salesman_code', { ascending: true });

      if (error) throw error;
      setSalesmen(data || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const generateSalesmanCode = async (firstName: string, lastName: string) => {
    if (!firstName.trim() || !lastName.trim()) return '';
    
    try {
      const initials = (firstName.trim()[0] + lastName.trim()[0]).toUpperCase();
      
      if (!initials) return '';

      const { count, error } = await supabase
        .from('salesmen')
        .select('*', { count: 'exact', head: true });

      if (error) throw error;

      const nextNum = (count || 0) + 1;
      return `${initials}${String(nextNum).padStart(2, '0')}`;
    } catch (err) {
      console.error('Error generating salesman code:', err);
      return '';
    }
  };

  const handleAdd = async () => {
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      if (!formData.firstName?.trim() || !formData.lastName?.trim()) {
        setError('Both First Name and Last Name are required');
        setLoading(false);
        return;
      }

      if (formData.mobile && formData.mobile.length !== 10) {
        setError('Mobile number must be exactly 10 digits');
        setLoading(false);
        return;
      }

      const payload = {
        name: `${formData.firstName.trim()} ${formData.lastName.trim()}`,
        salesman_code: formData.salesman_code,
        mobile: formData.mobile,
        active: true
      };

      const { error: err } = await supabase
        .from('salesmen')
        .insert([payload]);

      if (err) throw err;

      setSuccess('Salesman added successfully!');
      setFormData({});
      setShowAddForm(false);
      loadSalesmen();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdate = async (id: string) => {
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      if (!formData.firstName?.trim() || !formData.lastName?.trim()) {
        setError('Both First Name and Last Name are required');
        setLoading(false);
        return;
      }

      if (formData.mobile && formData.mobile.length !== 10) {
        setError('Mobile number must be exactly 10 digits');
        setLoading(false);
        return;
      }

      const { error: err } = await supabase
        .from('salesmen')
        .update({
          name: `${formData.firstName.trim()} ${formData.lastName.trim()}`,
          mobile: formData.mobile,
          active: formData.active
        })
        .eq('id', id);

      if (err) throw err;

      setSuccess('Salesman updated successfully!');
      setEditingId(null);
      setFormData({});
      loadSalesmen();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const filteredSalesmen = salesmen.filter(s => 
    s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.salesman_code.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center">
          <h3 className="text-xl font-bold text-gray-800">Salesman Management</h3>
        </div>
        <button
          onClick={async () => {
            if (!showAddForm) {
              setFormData({ firstName: '', lastName: '', salesman_code: '', mobile: '' });
            }
            setShowAddForm(!showAddForm);
          }}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center shadow-md"
        >
          {showAddForm ? <X className="w-5 h-5 mr-2" /> : <Plus className="w-5 h-5 mr-2" />}
          {showAddForm ? 'Cancel' : 'Add Salesman'}
        </button>
      </div>

      {error && <div className="p-4 bg-red-50 text-red-600 rounded-lg">{error}</div>}
      {success && <div className="p-4 bg-green-50 text-green-600 rounded-lg">{success}</div>}

      <div className="relative">
        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search by salesman name or code..."
          className="w-full pl-10 pr-4 py-3 border-2 border-gray-100 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
        />
      </div>

      {showAddForm && (
        <div className="p-6 bg-gray-50 rounded-lg border-2 border-blue-100 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">First Name *</label>
                <input
                  type="text"
                  value={formData.firstName || ''}
                  onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Last Name *</label>
                <input
                  type="text"
                  value={formData.lastName || ''}
                  onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Salesman Code</label>
              <input
                type="text"
                value={formData.salesman_code || ''}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg bg-gray-100 cursor-not-allowed"
                disabled
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Mobile</label>
              <input
                type="tel"
                value={formData.mobile || ''}
                onChange={(e) => setFormData({ ...formData, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                placeholder="10-digit mobile number"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              onClick={handleAdd}
              disabled={loading}
              className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center"
            >
              {loading ? <Loader className="w-5 h-5 mr-2 animate-spin" /> : <Save className="w-5 h-5 mr-2" />}
              Save Salesman
            </button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto bg-white rounded-lg shadow">
        <table className="w-full">
          <thead>
            <tr className="bg-gray-50 border-b">
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Code</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Mobile</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {filteredSalesmen.map((s) => (
              <tr key={s.id}>
                <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-blue-600 font-mono">{s.salesman_code}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-800 font-medium capitalize">
                  {editingId === s.id ? (
                    <div className="flex gap-2">
                       <input
                        type="text"
                        value={formData.firstName || ''}
                        onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                        className="w-1/2 px-2 py-1 border rounded"
                        placeholder="First"
                      />
                      <input
                        type="text"
                        value={formData.lastName || ''}
                        onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                        className="w-1/2 px-2 py-1 border rounded"
                        placeholder="Last"
                      />
                    </div>
                  ) : s.name}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                  {editingId === s.id ? (
                    <input
                      type="tel"
                      value={formData.mobile || ''}
                      onChange={(e) => setFormData({ ...formData, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                      className="w-full px-2 py-1 border rounded"
                      placeholder="10 digits"
                    />
                  ) : s.mobile || '-'}
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  {editingId === s.id ? (
                    <select
                      value={formData.active ? 'true' : 'false'}
                      onChange={(e) => setFormData({ ...formData, active: e.target.value === 'true' })}
                      className="px-2 py-1 border rounded"
                    >
                      <option value="true">Active</option>
                      <option value="false">Inactive</option>
                    </select>
                  ) : (
                    <span className={`px-2 py-1 rounded-full text-xs font-semibold ${s.active ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                      {s.active ? 'Active' : 'Inactive'}
                    </span>
                  )}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                  {editingId === s.id ? (
                    <div className="flex gap-2">
                      <button onClick={() => handleUpdate(s.id)} className="text-green-600 hover:text-green-900">
                        <Save className="w-5 h-5" />
                      </button>
                      <button onClick={() => setEditingId(null)} className="text-gray-600 hover:text-gray-900">
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        const [first = '', ...rest] = (s.name || '').split(' ');
                        setEditingId(s.id);
                        setFormData({ 
                          ...s, 
                          firstName: first, 
                          lastName: rest.join(' ') 
                        });
                      }}
                      className="text-blue-600 hover:text-blue-900"
                    >
                      <Edit2 className="w-5 h-5" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
