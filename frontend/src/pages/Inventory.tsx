import { useDialogStore } from '../store/dialogStore';
import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Search, AlertTriangle, ArrowRightLeft, SlidersHorizontal, X } from 'lucide-react';
import api from '../api/axios';
import { useSettingsStore } from '../store/settingsStore';

const Inventory = () => {
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [ledger, setLedger] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>({
    totalSkus: 0, totalUnits: 0, costValue: 0, retailValue: 0, potentialProfit: 0,
    lowStockCount: 0, outOfStockCount: 0, reorderItems: []
  });
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedWarehouse, setSelectedWarehouse] = useState('');
  const [stockFilter, setStockFilter] = useState('all');
  const [activeTab, setActiveTab] = useState<'status' | 'reorder' | 'ledger'>('status');
  const { currencySymbol } = useSettingsStore();

  // Transfer Modal State
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [transferData, setTransferData] = useState({
    from_warehouse_id: '', to_warehouse_id: '', quantity: 1, reason: ''
  });

  // Adjust Modal State
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [adjustData, setAdjustData] = useState({
    adjustment_type: 'Addition', quantity: 1, reason: ''
  });

  const fetchData = async () => {
    try {
      setLoading(true);
      const whRes = await api.get('/warehouses');
      setWarehouses(whRes.data);

      const activeWh = selectedWarehouse || (whRes.data.length > 0 ? whRes.data.find((w: any) => w.is_default)?.id || whRes.data[0].id : '');
      if (!selectedWarehouse && activeWh) setSelectedWarehouse(String(activeWh));

      const [stockRes, ledgerRes, catRes, sumRes] = await Promise.all([
        api.get(`/warehouses/stock?warehouse_id=${activeWh}`),
        api.get(`/warehouses/ledger?warehouse_id=${activeWh}`),
        api.get('/categories'),
        api.get(`/inventory/summary?warehouse_id=${activeWh}`),
      ]);

      setProducts(stockRes.data);
      setLedger(ledgerRes.data);
      setCategories(catRes.data);
      setSummary(sumRes.data);
    } catch (error) {
      console.error('Failed to fetch inventory data', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [selectedWarehouse, activeTab]);

  const handleTransfer = (prod: any) => {
    setSelectedProduct(prod);
    setTransferData({
      from_warehouse_id: String(prod.warehouse_id),
      to_warehouse_id: '',
      quantity: 1,
      reason: '',
    });
    setIsTransferModalOpen(true);
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (transferData.from_warehouse_id === transferData.to_warehouse_id) {
        useDialogStore.getState().alert('Error', 'Source and destination warehouse must be different');
        return;
      }
      await api.post('/inventory/transfer', {
        product_id: selectedProduct.product_id,
        ...transferData,
      });
      setIsTransferModalOpen(false);
      fetchData();
      useDialogStore.getState().alert('Success', 'Stock transferred successfully');
    } catch (error: any) {
      useDialogStore.getState().alert('Error', error.response?.data?.message || 'Failed to transfer stock');
    }
  };

  const handleOpenAdjust = (prod: any) => {
    setSelectedProduct(prod);
    setAdjustData({ adjustment_type: 'Addition', quantity: 1, reason: '' });
    setIsAdjustModalOpen(true);
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/inventory/adjust', {
        product_id: selectedProduct.product_id,
        warehouse_id: selectedProduct.warehouse_id || selectedWarehouse,
        ...adjustData,
      });
      setIsAdjustModalOpen(false);
      fetchData();
      useDialogStore.getState().alert('Success', 'Stock adjusted successfully');
    } catch (error: any) {
      useDialogStore.getState().alert('Error', error.response?.data?.message || 'Failed to adjust stock');
    }
  };

  const filteredProducts = products.filter(p => {
    const matchesSearch =
      p.name?.toLowerCase().includes(search.toLowerCase()) ||
      (p.barcode && p.barcode.includes(search)) ||
      (p.sku && p.sku.toLowerCase().includes(search.toLowerCase()));
    const matchesCategory = selectedCategory ? String(p.category) === String(selectedCategory) || String(p.category_id) === String(selectedCategory) : true;
    let matchesStock = true;
    if (stockFilter === 'low') matchesStock = p.stock > 0 && p.stock <= p.reorder_level;
    if (stockFilter === 'out') matchesStock = p.stock <= 0;
    return matchesSearch && matchesCategory && matchesStock;
  });

  const filteredLedger = ledger.filter(l =>
    l.product?.toLowerCase().includes(search.toLowerCase()) ||
    (l.reference_id && l.reference_id.toLowerCase().includes(search.toLowerCase()))
  );

  const filteredReorder = (summary.reorderItems || []).filter((r: any) =>
    r.name?.toLowerCase().includes(search.toLowerCase()) ||
    (r.sku && r.sku.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Inventory & Valuation</h1>
          <p className="text-xs text-muted-foreground">Warehouse stock levels, cost/retail valuation, reorder alerts, and audit ledger</p>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-md border border-border bg-card p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Inventory Cost Value</div>
          <div className="text-xl font-bold mt-1 tabular-nums">{currencySymbol}{Number(summary.costValue || 0).toFixed(2)}</div>
        </div>
        <div className="rounded-md border border-border bg-card p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Retail Value / Margin</div>
          <div className="text-xl font-bold mt-1 tabular-nums text-emerald-700">
            {currencySymbol}{Number(summary.retailValue || 0).toFixed(2)}
          </div>
          <div className="text-[11px] text-muted-foreground">Est. Profit: {currencySymbol}{Number(summary.potentialProfit || 0).toFixed(2)}</div>
        </div>
        <div className="rounded-md border border-border bg-card p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Total Stock Units</div>
          <div className="text-xl font-bold mt-1 tabular-nums">{summary.totalUnits || 0} <span className="text-xs font-normal text-muted-foreground">({summary.totalSkus || 0} SKUs)</span></div>
        </div>
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-destructive flex items-center gap-1">
            <AlertTriangle className="h-3.5 w-3.5" /> Reorder / Out of Stock
          </div>
          <div className="text-xl font-bold mt-1 text-destructive">
            {summary.lowStockCount || 0} Low · {summary.outOfStockCount || 0} Out
          </div>
        </div>
      </div>

      {/* Tabs + Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex gap-1 bg-muted p-1 rounded-md w-fit">
          <button onClick={() => setActiveTab('status')} className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors ${activeTab === 'status' ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
            Stock Status
          </button>
          <button onClick={() => setActiveTab('reorder')} className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors ${activeTab === 'reorder' ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
            Reorder Alerts ({(summary.reorderItems || []).length})
          </button>
          <button onClick={() => setActiveTab('ledger')} className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors ${activeTab === 'ledger' ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
            Stock Ledger
          </button>
        </div>

        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative w-52">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search product, SKU, ref..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-8 w-full h-8 rounded-md border border-input bg-white pr-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <select value={selectedWarehouse} onChange={(e) => setSelectedWarehouse(e.target.value)} className="h-8 rounded-md border border-input bg-white px-2.5 text-xs">
            {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
          {activeTab === 'status' && (
            <>
              <select value={selectedCategory} onChange={(e) => setSelectedCategory(e.target.value)} className="h-8 rounded-md border border-input bg-white px-2.5 text-xs">
                <option value="">All Categories</option>
                {categories.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
              </select>
              <select value={stockFilter} onChange={(e) => setStockFilter(e.target.value)} className="h-8 rounded-md border border-input bg-white px-2.5 text-xs">
                <option value="all">All Stock</option>
                <option value="low">Low Stock</option>
                <option value="out">Out of Stock</option>
              </select>
            </>
          )}
        </div>
      </div>

      {/* Tables */}
      <div className="rounded-md border border-border bg-card shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          {activeTab === 'status' ? (
            <table className="w-full text-xs text-left whitespace-nowrap win-table">
              <thead>
                <tr>
                  <th>Product & SKU</th>
                  <th>Category</th>
                  <th className="text-center">On Hand</th>
                  <th className="text-center">Reorder Point</th>
                  <th className="text-right">Unit Cost</th>
                  <th className="text-right">Stock Value</th>
                  <th className="text-center">Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={8} className="text-center py-8 text-muted-foreground">Loading...</td></tr>
                ) : filteredProducts.length === 0 ? (
                  <tr><td colSpan={8} className="text-center py-8 text-muted-foreground">No items found.</td></tr>
                ) : filteredProducts.map((p) => {
                  const isOut = p.stock <= 0;
                  const isLow = p.stock > 0 && p.stock <= p.reorder_level;
                  return (
                    <tr key={p.id} className={isOut || isLow ? 'bg-red-50/30' : ''}>
                      <td className="font-semibold text-foreground">{p.name} <span className="text-[11px] text-muted-foreground font-normal ml-1">{p.sku}</span></td>
                      <td className="text-muted-foreground">{p.category || '-'}</td>
                      <td className="text-center font-bold tabular-nums">
                        <span className={isOut ? 'text-destructive' : isLow ? 'text-amber-600' : 'text-emerald-600'}>{p.stock}</span>
                      </td>
                      <td className="text-center text-muted-foreground">{p.reorder_level}</td>
                      <td className="text-right tabular-nums">{currencySymbol}{Number(p.purchase_price).toFixed(2)}</td>
                      <td className="text-right font-semibold tabular-nums">{currencySymbol}{(p.stock * p.purchase_price).toFixed(2)}</td>
                      <td className="text-center">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                          isOut ? 'bg-red-50 text-destructive border-red-200' :
                          isLow ? 'bg-amber-50 text-amber-700 border-amber-200' :
                          'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}>
                          {isOut ? 'Out of Stock' : isLow ? 'Low Stock' : 'In Stock'}
                        </span>
                      </td>
                      <td className="text-right">
                        <div className="flex justify-end gap-1.5">
                          <button onClick={() => handleOpenAdjust(p)} className="px-2.5 py-1 rounded border border-border hover:bg-muted inline-flex items-center gap-1 font-medium">
                            <SlidersHorizontal className="h-3 w-3" /> Adjust
                          </button>
                          <button onClick={() => handleTransfer(p)} className="px-2.5 py-1 rounded border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 inline-flex items-center gap-1 font-medium">
                            <ArrowRightLeft className="h-3 w-3" /> Transfer
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : activeTab === 'reorder' ? (
            <table className="w-full text-xs text-left whitespace-nowrap win-table">
              <thead>
                <tr>
                  <th>Product & SKU</th>
                  <th>Preferred Vendor</th>
                  <th className="text-center">On Hand</th>
                  <th className="text-center">Reorder Point</th>
                  <th className="text-center">Suggested Order</th>
                  <th className="text-right">Est. Unit Cost</th>
                  <th className="text-right">Est. Order Cost</th>
                </tr>
              </thead>
              <tbody>
                {filteredReorder.length === 0 ? (
                  <tr><td colSpan={7} className="text-center py-8 text-muted-foreground">All items are well stocked!</td></tr>
                ) : filteredReorder.map((r: any) => (
                  <tr key={r.id}>
                    <td className="font-semibold text-foreground">{r.name} <span className="text-[11px] text-muted-foreground font-normal ml-1">{r.sku}</span></td>
                    <td>{r.supplier_name || <span className="text-muted-foreground">Not Assigned</span>}</td>
                    <td className="text-center font-bold text-destructive">{r.stock}</td>
                    <td className="text-center">{r.reorder_level}</td>
                    <td className="text-center font-semibold text-primary">+{r.suggested_qty}</td>
                    <td className="text-right tabular-nums">{currencySymbol}{Number(r.purchase_price).toFixed(2)}</td>
                    <td className="text-right font-bold tabular-nums">{currencySymbol}{(r.suggested_qty * Number(r.purchase_price)).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs text-left whitespace-nowrap win-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Product</th>
                  <th>Transaction</th>
                  <th className="text-center">In</th>
                  <th className="text-center">Out</th>
                  <th className="text-center">Balance</th>
                  <th>Reference</th>
                  <th>Notes</th>
                  <th className="text-right">User</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={9} className="text-center py-8 text-muted-foreground">Loading...</td></tr>
                ) : filteredLedger.length === 0 ? (
                  <tr><td colSpan={9} className="text-center py-8 text-muted-foreground">No stock movements logged yet.</td></tr>
                ) : filteredLedger.map((l) => (
                  <tr key={l.id}>
                    <td className="text-muted-foreground">{new Date(l.created_at).toLocaleString()}</td>
                    <td className="font-semibold text-foreground">{l.product}</td>
                    <td>
                      <span className="px-2 py-0.5 rounded text-[11px] bg-muted border border-border font-medium">{l.transaction_type}</span>
                    </td>
                    <td className="text-center font-semibold text-emerald-600">{l.qty_in > 0 ? `+${l.qty_in}` : '-'}</td>
                    <td className="text-center font-semibold text-destructive">{l.qty_out > 0 ? `-${l.qty_out}` : '-'}</td>
                    <td className="text-center font-bold">{l.current_balance}</td>
                    <td className="text-muted-foreground">{l.reference_id || '-'}</td>
                    <td className="text-muted-foreground max-w-[180px] truncate">{l.notes || '-'}</td>
                    <td className="text-right text-muted-foreground">{l.user || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Adjust Stock Modal */}
      {isAdjustModalOpen && selectedProduct && createPortal(
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[9999] p-4">
          <div className="bg-card p-6 rounded-lg shadow-xl border border-border w-full max-w-md relative">
            <button onClick={() => setIsAdjustModalOpen(false)} className="absolute top-4 right-4 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
            <h2 className="text-lg font-bold mb-1">Adjust Stock</h2>
            <p className="text-xs text-muted-foreground mb-4">Product: <strong className="text-foreground">{selectedProduct.name}</strong> (Current: {selectedProduct.stock})</p>

            <form onSubmit={handleAdjustSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Adjustment Type *</label>
                <select value={adjustData.adjustment_type} onChange={(e) => setAdjustData({ ...adjustData, adjustment_type: e.target.value })} className="w-full h-9 px-3 rounded-md border border-input bg-background">
                  <option value="Addition">Addition (Stock In / Found)</option>
                  <option value="Reduction">Reduction (Shrinkage / Correction)</option>
                  <option value="Damage">Damage / Expired Write-off</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Quantity *</label>
                <input type="number" min="1" value={adjustData.quantity} onChange={(e) => setAdjustData({ ...adjustData, quantity: parseInt(e.target.value) || 1 })} className="w-full h-9 px-3 rounded-md border border-input bg-background" required />
              </div>
              <div>
                <label className="block font-semibold mb-1">Reason / Audit Note *</label>
                <textarea value={adjustData.reason} onChange={(e) => setAdjustData({ ...adjustData, reason: e.target.value })} placeholder="Why is this stock being adjusted?" className="w-full p-2.5 rounded-md border border-input bg-background min-h-[70px]" required />
              </div>
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setIsAdjustModalOpen(false)} className="flex-1 h-9 btn-secondary">Cancel</button>
                <button type="submit" className="flex-1 h-9 btn-primary">Apply Adjustment</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Transfer Stock Modal */}
      {isTransferModalOpen && selectedProduct && createPortal(
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[9999] p-4">
          <div className="bg-card p-6 rounded-lg shadow-xl border border-border w-full max-w-md relative">
            <button onClick={() => setIsTransferModalOpen(false)} className="absolute top-4 right-4 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
            <h2 className="text-lg font-bold mb-1">Transfer Stock</h2>
            <p className="text-xs text-muted-foreground mb-4">Product: <strong className="text-foreground">{selectedProduct.name}</strong></p>

            <form onSubmit={handleTransferSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">From Warehouse</label>
                <select disabled value={transferData.from_warehouse_id} className="w-full h-9 px-3 rounded-md border border-input bg-muted text-muted-foreground">
                  {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">To Warehouse *</label>
                <select required value={transferData.to_warehouse_id} onChange={(e) => setTransferData({ ...transferData, to_warehouse_id: e.target.value })} className="w-full h-9 px-3 rounded-md border border-input bg-background">
                  <option value="">Select Destination Warehouse</option>
                  {warehouses.filter(w => String(w.id) !== String(selectedProduct.warehouse_id)).map(w => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Quantity (Available: {selectedProduct.stock}) *</label>
                <input type="number" min="1" max={selectedProduct.stock} value={transferData.quantity} onChange={(e) => setTransferData({ ...transferData, quantity: parseInt(e.target.value) || 1 })} className="w-full h-9 px-3 rounded-md border border-input bg-background" required />
              </div>
              <div>
                <label className="block font-semibold mb-1">Reason / Notes</label>
                <textarea value={transferData.reason} onChange={(e) => setTransferData({ ...transferData, reason: e.target.value })} className="w-full p-2.5 rounded-md border border-input bg-background min-h-[70px]" />
              </div>
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setIsTransferModalOpen(false)} className="flex-1 h-9 btn-secondary">Cancel</button>
                <button type="submit" className="flex-1 h-9 btn-primary">Confirm Transfer</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default Inventory;
