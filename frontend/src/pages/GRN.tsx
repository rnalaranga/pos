import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus, Search, FileText, DollarSign, X, ClipboardList,
  PackageCheck, Printer, Trash2, CheckCircle2, AlertCircle
} from 'lucide-react';
import api from '../api/axios';
import { useDialogStore } from '../store/dialogStore';
import { useSettingsStore } from '../store/settingsStore';
import GRNPreviewModal from '../components/modals/GRNPreviewModal';

const TERMS_DAYS: Record<string, number> = {
  'Due on Receipt': 0,
  'Net 7': 7,
  'Net 15': 15,
  'Net 30': 30,
  'Net 45': 45,
  'Net 60': 60,
  'Net 90': 90,
};

function calcDueDate(terms: string): string {
  const days = TERMS_DAYS[terms] ?? 30;
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

const GRN = () => {
  const [activeTab, setActiveTab] = useState<'grn' | 'po'>('grn');
  const [grns, setGrns] = useState<any[]>([]);
  const [pos, setPos] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [selectedSupplier, setSelectedSupplier] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [previewGrnId, setPreviewGrnId] = useState<number | null>(null);
  const { currencySymbol, settings } = useSettingsStore();

  // Create GRN Modal State
  const [isCreatingGrn, setIsCreatingGrn] = useState(false);
  const [grnForm, setGrnForm] = useState({
    supplier_id: '',
    warehouse_id: '',
    reference_number: `GRN-${Date.now()}`,
    payment_terms: 'Net 30',
    due_date: calcDueDate('Net 30'),
    po_id: '' as string | number,
    notes: '',
  });
  const [grnItems, setGrnItems] = useState<any[]>([]);
  const [selectedProduct, setSelectedProduct] = useState('');
  const [itemForm, setItemForm] = useState({ quantity: 1, purchase_price: 0 });

  // Create PO Modal State
  const [isCreatingPo, setIsCreatingPo] = useState(false);
  const [poForm, setPoForm] = useState({
    supplier_id: '',
    po_number: `PO-${Date.now()}`,
    expected_date: calcDueDate('Net 7'),
    status: 'Pending',
    notes: '',
  });
  const [poItems, setPoItems] = useState<any[]>([]);
  const [poSelectedProduct, setPoSelectedProduct] = useState('');
  const [poItemForm, setPoItemForm] = useState({ quantity: 1, purchase_price: 0 });

  // Payment Modal State
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [activeGrn, setActiveGrn] = useState<any>(null);
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    payment_method: 'Bank Transfer',
    payment_date: new Date().toISOString().slice(0, 10),
    reference_number: '',
    notes: '',
  });

  const fetchData = async () => {
    try {
      setLoading(true);
      const [grnRes, poRes] = await Promise.all([
        api.get('/grn'),
        api.get('/purchase-orders'),
      ]);
      setGrns(grnRes.data);
      setPos(poRes.data);
    } catch (error) {
      console.error('Failed to fetch purchasing data', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchDependencies = async () => {
    try {
      const [supRes, prodRes, whRes] = await Promise.all([
        api.get('/suppliers'),
        api.get('/products'),
        api.get('/warehouses'),
      ]);
      setSuppliers(supRes.data);
      setProducts(prodRes.data.filter((p: any) => !p.is_service));
      setWarehouses(whRes.data);
    } catch (error) {
      console.error('Failed to fetch dependencies', error);
    }
  };

  useEffect(() => {
    fetchData();
    fetchDependencies();
  }, []);

  const defaultWhId = warehouses.find(w => w.is_default)?.id || warehouses[0]?.id || '';

  // ── GRN Handlers ────────────────────────────────────────────────────────
  const handleCreateNewGrn = () => {
    setGrnForm({
      supplier_id: '',
      warehouse_id: defaultWhId ? String(defaultWhId) : '',
      reference_number: `GRN-${Date.now()}`,
      payment_terms: 'Net 30',
      due_date: calcDueDate('Net 30'),
      po_id: '',
      notes: '',
    });
    setGrnItems([]);
    setIsCreatingGrn(true);
  };

  const handleGrnSupplierChange = (supId: string) => {
    const sup = suppliers.find(s => String(s.id) === supId);
    const terms = sup?.payment_terms || 'Net 30';
    setGrnForm(prev => ({
      ...prev,
      supplier_id: supId,
      payment_terms: terms,
      due_date: calcDueDate(terms),
    }));
  };

  const handleGrnTermsChange = (terms: string) => {
    setGrnForm(prev => ({
      ...prev,
      payment_terms: terms,
      due_date: calcDueDate(terms),
    }));
  };

  const handleReceiveFromPO = async (poId: number) => {
    try {
      const res = await api.get(`/purchase-orders/${poId}`);
      const po = res.data;
      const remainingItems = (po.items || [])
        .map((it: any) => {
          const rem = Math.max(0, Number(it.quantity) - Number(it.received_qty || 0));
          return {
            product_id: it.product_id,
            name: it.product_name,
            quantity: rem,
            max_qty: rem,
            purchase_price: Number(it.purchase_price),
            total: rem * Number(it.purchase_price),
          };
        })
        .filter((it: any) => it.quantity > 0);

      if (remainingItems.length === 0) {
        useDialogStore.getState().alert('Info', 'All items on this Purchase Order have already been received.');
        return;
      }

      const terms = po.supplier_terms || 'Net 30';
      setGrnForm({
        supplier_id: String(po.supplier_id),
        warehouse_id: defaultWhId ? String(defaultWhId) : '',
        reference_number: `GRN-${Date.now()}`,
        payment_terms: terms,
        due_date: calcDueDate(terms),
        po_id: po.id,
        notes: `Received against ${po.po_number}`,
      });
      setGrnItems(remainingItems);
      setIsCreatingGrn(true);
    } catch {
      useDialogStore.getState().alert('Error', 'Failed to load Purchase Order items');
    }
  };

  const handleProductSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const prodId = e.target.value;
    setSelectedProduct(prodId);
    if (prodId) {
      const p = products.find(pr => pr.id.toString() === prodId);
      if (p) setItemForm({ quantity: 1, purchase_price: Number(p.purchase_price) || 0 });
    }
  };

  const handleAddGrnItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;
    const p = products.find(pr => pr.id.toString() === selectedProduct);
    if (!p) return;

    setGrnItems([...grnItems, {
      product_id: p.id,
      name: p.name,
      quantity: itemForm.quantity,
      purchase_price: itemForm.purchase_price,
      total: itemForm.quantity * itemForm.purchase_price,
    }]);
    setSelectedProduct('');
    setItemForm({ quantity: 1, purchase_price: 0 });
  };

  const handleSubmitGRN = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grnForm.supplier_id) return useDialogStore.getState().alert('Message', 'Select a supplier');
    if (grnItems.length === 0) return useDialogStore.getState().alert('Message', 'Add at least one item');

    if (!await useDialogStore.getState().confirm('Confirm GRN / Bill', 'Complete this GRN? Stock levels and vendor balance will be updated immediately.')) {
      return;
    }

    try {
      const total_amount = grnItems.reduce((acc, item) => acc + Number(item.total), 0);
      await api.post('/grn', {
        ...grnForm,
        po_id: grnForm.po_id || null,
        warehouse_id: grnForm.warehouse_id || null,
        total_amount,
        items: grnItems,
      });
      useDialogStore.getState().alert('Success', 'GRN & Vendor Bill recorded successfully');
      setIsCreatingGrn(false);
      fetchData();
    } catch (error: any) {
      useDialogStore.getState().alert('Error', error.response?.data?.message || 'Failed to create GRN');
    }
  };

  // ── PO Handlers ─────────────────────────────────────────────────────────
  const handleCreateNewPo = () => {
    setPoForm({
      supplier_id: '',
      po_number: `PO-${Date.now()}`,
      expected_date: calcDueDate('Net 7'),
      status: 'Pending',
      notes: '',
    });
    setPoItems([]);
    setIsCreatingPo(true);
  };

  const handlePoProductSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const prodId = e.target.value;
    setPoSelectedProduct(prodId);
    if (prodId) {
      const p = products.find(pr => pr.id.toString() === prodId);
      if (p) setPoItemForm({ quantity: 1, purchase_price: Number(p.purchase_price) || 0 });
    }
  };

  const handleAddPoItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!poSelectedProduct) return;
    const p = products.find(pr => pr.id.toString() === poSelectedProduct);
    if (!p) return;

    setPoItems([...poItems, {
      product_id: p.id,
      name: p.name,
      sku: p.sku,
      quantity: poItemForm.quantity,
      purchase_price: poItemForm.purchase_price,
      total: poItemForm.quantity * poItemForm.purchase_price,
    }]);
    setPoSelectedProduct('');
    setPoItemForm({ quantity: 1, purchase_price: 0 });
  };

  const handleSubmitPO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!poForm.supplier_id) return useDialogStore.getState().alert('Message', 'Select a supplier');
    if (poItems.length === 0) return useDialogStore.getState().alert('Message', 'Add at least one item');

    try {
      await api.post('/purchase-orders', {
        ...poForm,
        items: poItems,
      });
      useDialogStore.getState().alert('Success', 'Purchase Order created successfully');
      setIsCreatingPo(false);
      fetchData();
    } catch (error: any) {
      useDialogStore.getState().alert('Error', error.response?.data?.message || 'Failed to create PO');
    }
  };

  const handleUpdatePoStatus = async (poId: number, status: string) => {
    try {
      await api.put(`/purchase-orders/${poId}/status`, { status });
      fetchData();
    } catch (error: any) {
      useDialogStore.getState().alert('Error', error.response?.data?.message || 'Failed to update PO status');
    }
  };

  const handleDeletePo = async (poId: number) => {
    if (!await useDialogStore.getState().confirm('Delete PO', 'Delete this Purchase Order?')) return;
    try {
      await api.delete(`/purchase-orders/${poId}`);
      fetchData();
    } catch (error: any) {
      useDialogStore.getState().alert('Error', error.response?.data?.message || 'Cannot delete PO');
    }
  };

  const handlePrintPO = async (poId: number) => {
    try {
      const res = await api.get(`/purchase-orders/${poId}`);
      const po = res.data;
      const rowsHtml = (po.items || []).map((it: any, idx: number) => `
        <tr>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${idx + 1}</td>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${it.product_name} ${it.sku ? `(${it.sku})` : ''}</td>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:center;">${it.quantity}</td>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;">${currencySymbol}${Number(it.purchase_price).toFixed(2)}</td>
          <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600;">${currencySymbol}${Number(it.total).toFixed(2)}</td>
        </tr>
      `).join('');

      const html = `
        <html><head><title>PO ${po.po_number}</title>
        <style>
          body { font-family: system-ui, sans-serif; padding: 32px; color: #0f172a; max-width: 800px; margin: 0 auto; }
          .top { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 24px; }
          table { width: 100%; border-collapse: collapse; margin-top: 16px; }
          th { background: #f8fafc; text-align: left; padding: 8px; font-size: 12px; text-transform: uppercase; border-bottom: 2px solid #cbd5e1; }
        </style></head><body>
          <div class="top">
            <div>
              <h1 style="margin:0;font-size:22px;">PURCHASE ORDER</h1>
              <div style="color:#475569;margin-top:4px;">${settings.company_name || 'Enterprise POS'}</div>
            </div>
            <div style="text-align:right;">
              <div style="font-weight:700;font-size:16px;">${po.po_number}</div>
              <div style="font-size:12px;color:#475569;">Date: ${new Date(po.created_at).toLocaleDateString()}</div>
              ${po.expected_date ? `<div style="font-size:12px;color:#475569;">Expected: ${new Date(po.expected_date).toLocaleDateString()}</div>` : ''}
            </div>
          </div>
          <div style="margin-bottom:20px;">
            <div style="font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;">Vendor</div>
            <div style="font-weight:700;font-size:15px;">${po.supplier_name}</div>
            ${po.supplier_phone ? `<div style="font-size:13px;">${po.supplier_phone}</div>` : ''}
            ${po.supplier_address ? `<div style="font-size:13px;color:#475569;">${po.supplier_address}</div>` : ''}
          </div>
          <table>
            <thead>
              <tr><th>#</th><th>Item</th><th style="text-align:center;">Qty</th><th style="text-align:right;">Unit Cost</th><th style="text-align:right;">Total</th></tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <div style="text-align:right;margin-top:20px;font-size:18px;font-weight:700;">
            Total Amount: ${currencySymbol}${Number(po.total_amount).toFixed(2)}
          </div>
          ${po.notes ? `<div style="margin-top:24px;padding:12px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;"><strong>Notes:</strong> ${po.notes}</div>` : ''}
        </body></html>
      `;
      const win = window.open('', '_blank');
      if (win) {
        win.document.write(html);
        win.document.close();
        setTimeout(() => { win.print(); }, 250);
      }
    } catch {
      useDialogStore.getState().alert('Error', 'Failed to print PO');
    }
  };

  // ── Payment Modal Handlers ──────────────────────────────────────────────
  const handleOpenPayment = (grn: any) => {
    setActiveGrn(grn);
    const remaining = Math.max(0, Number(grn.total_amount) - Number(grn.paid_amount || 0));
    setPaymentForm({
      amount: remaining.toFixed(2),
      payment_method: 'Bank Transfer',
      payment_date: new Date().toISOString().slice(0, 10),
      reference_number: `PAY-${Date.now().toString().slice(-6)}`,
      notes: `Payment for ${grn.reference_number}`,
    });
    setIsPaymentModalOpen(true);
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post(`/suppliers/${activeGrn.supplier_id}/payments`, {
        amount: Number(paymentForm.amount),
        payment_method: paymentForm.payment_method,
        payment_date: paymentForm.payment_date,
        reference_number: paymentForm.reference_number,
        notes: paymentForm.notes,
        grn_id: activeGrn.id,
      });
      useDialogStore.getState().alert('Success', 'Payment recorded successfully');
      setIsPaymentModalOpen(false);
      fetchData();
    } catch (error: any) {
      useDialogStore.getState().alert('Error', error.response?.data?.message || 'Failed to record payment');
    }
  };

  // ── Computed Metrics & Filters ──────────────────────────────────────────
  const todayStr = new Date().toISOString().slice(0, 10);
  const openPos = pos.filter(p => ['Draft', 'Pending', 'Approved', 'Partial'].includes(p.status));
  const openPoValue = openPos.reduce((sum, p) => sum + Number(p.total_amount || 0), 0);
  const unpaidGrns = grns.filter(g => g.status === 'Completed' && (Number(g.total_amount) - Number(g.paid_amount || 0)) > 0.005);
  const totalPayables = unpaidGrns.reduce((sum, g) => sum + (Number(g.total_amount) - Number(g.paid_amount || 0)), 0);
  const overdueBills = unpaidGrns.filter(g => {
    const due = g.due_date ? String(g.due_date).slice(0, 10) : null;
    return due && due < todayStr;
  });

  const filteredGrns = grns.filter(g => {
    const matchesSearch =
      g.reference_number.toLowerCase().includes(search.toLowerCase()) ||
      g.supplier_name.toLowerCase().includes(search.toLowerCase()) ||
      (g.po_number && g.po_number.toLowerCase().includes(search.toLowerCase()));
    const matchesSupplier = selectedSupplier ? String(g.supplier_id) === String(selectedSupplier) : true;
    const matchesPayment =
      paymentFilter === 'all' ? true :
      paymentFilter === 'overdue' ? (Number(g.total_amount) - Number(g.paid_amount || 0) > 0.005 && g.due_date && String(g.due_date).slice(0, 10) < todayStr) :
      g.payment_status === paymentFilter;

    let matchesDate = true;
    if (startDate || endDate) {
      const gDate = new Date(g.created_at).setHours(0, 0, 0, 0);
      if (startDate && gDate < new Date(startDate).setHours(0, 0, 0, 0)) matchesDate = false;
      if (endDate && gDate > new Date(endDate).setHours(23, 59, 59, 999)) matchesDate = false;
    }
    return matchesSearch && matchesSupplier && matchesPayment && matchesDate;
  });

  const filteredPos = pos.filter(p => {
    const matchesSearch =
      p.po_number.toLowerCase().includes(search.toLowerCase()) ||
      p.supplier_name.toLowerCase().includes(search.toLowerCase());
    const matchesSupplier = selectedSupplier ? String(p.supplier_id) === String(selectedSupplier) : true;
    return matchesSearch && matchesSupplier;
  });

  const poBadgeClass = (status: string) => {
    switch (status) {
      case 'Completed': return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'Partial': return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'Approved': return 'bg-indigo-50 text-indigo-700 border-indigo-200';
      case 'Pending': return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'Cancelled': return 'bg-red-50 text-red-700 border-red-200';
      default: return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Purchasing, Purchase Orders & GRN</h1>
          <p className="text-xs text-muted-foreground">Create purchase orders, receive stock into warehouses, and manage vendor bills</p>
        </div>
        <div className="flex gap-2">
          <button onClick={handleCreateNewPo} className="flex items-center btn-secondary px-4 h-9 text-xs">
            <ClipboardList className="h-4 w-4 mr-1.5" /> New Purchase Order
          </button>
          <button onClick={handleCreateNewGrn} className="flex items-center btn-primary px-4 h-9 text-xs">
            <Plus className="h-4 w-4 mr-1.5" /> Receive Stock (GRN / Bill)
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-card border border-border rounded-md p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Open Purchase Orders</div>
          <div className="text-xl font-bold mt-1">{openPos.length} <span className="text-xs font-medium text-muted-foreground">({currencySymbol}{openPoValue.toFixed(2)})</span></div>
        </div>
        <div className="bg-card border border-border rounded-md p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Total Vendor Bills (GRN)</div>
          <div className="text-xl font-bold mt-1">{grns.length}</div>
        </div>
        <div className="bg-card border border-border rounded-md p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Unpaid Bills Balance</div>
          <div className="text-xl font-bold mt-1 text-amber-600">{currencySymbol}{totalPayables.toFixed(2)}</div>
        </div>
        <div className="bg-card border border-destructive/30 bg-destructive/5 rounded-md p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-destructive flex items-center gap-1">
            <AlertCircle className="h-3.5 w-3.5" /> Overdue Bills
          </div>
          <div className="text-xl font-bold mt-1 text-destructive">{overdueBills.length}</div>
        </div>
      </div>

      {/* Tabs + Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex gap-1 bg-muted p-1 rounded-md w-fit">
          <button
            onClick={() => setActiveTab('grn')}
            className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors ${activeTab === 'grn' ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
          >
            GRN / Vendor Bills ({grns.length})
          </button>
          <button
            onClick={() => setActiveTab('po')}
            className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors ${activeTab === 'po' ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
          >
            Purchase Orders ({pos.length})
          </button>
        </div>

        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative w-52">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="text"
              placeholder={activeTab === 'grn' ? 'Search GRN, PO, Vendor...' : 'Search PO, Vendor...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-8 w-full rounded-md border border-border bg-white pl-8 pr-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <select
            value={selectedSupplier}
            onChange={(e) => setSelectedSupplier(e.target.value)}
            className="h-8 rounded-md border border-border bg-white px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">All Vendors</option>
            {suppliers.map(s => <option key={s.id} value={s.id}>{s.company_name}</option>)}
          </select>
          {activeTab === 'grn' && (
            <>
              <select
                value={paymentFilter}
                onChange={(e) => setPaymentFilter(e.target.value)}
                className="h-8 rounded-md border border-border bg-white px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="all">All Statuses</option>
                <option value="Unpaid">Unpaid</option>
                <option value="Partial">Partial</option>
                <option value="Paid">Paid</option>
                <option value="overdue">Overdue Only</option>
              </select>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-8 rounded-md border border-border bg-white px-2 text-xs" />
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-8 rounded-md border border-border bg-white px-2 text-xs" />
            </>
          )}
        </div>
      </div>

      {/* Content Table */}
      <div className="rounded-md border border-border bg-card shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          {activeTab === 'grn' ? (
            <table className="w-full text-xs text-left whitespace-nowrap win-table">
              <thead>
                <tr>
                  <th>Bill / GRN Ref</th>
                  <th>Vendor</th>
                  <th>PO Ref</th>
                  <th>Bill Date</th>
                  <th>Due Date</th>
                  <th className="text-right">Total</th>
                  <th className="text-right">Paid</th>
                  <th className="text-right">Balance Due</th>
                  <th className="text-center">Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={10} className="text-center py-8 text-muted-foreground">Loading...</td></tr>
                ) : filteredGrns.length === 0 ? (
                  <tr><td colSpan={10} className="text-center py-8 text-muted-foreground">No GRNs / Vendor Bills found.</td></tr>
                ) : filteredGrns.map((g) => {
                  const bal = Math.max(0, Number(g.total_amount) - Number(g.paid_amount || 0));
                  const dueStr = g.due_date ? String(g.due_date).slice(0, 10) : '';
                  const isOverdue = bal > 0.005 && dueStr && dueStr < todayStr;

                  return (
                    <tr key={g.id}>
                      <td className="font-semibold text-foreground">{g.reference_number}</td>
                      <td>{g.supplier_name}</td>
                      <td>
                        {g.po_number ? (
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-medium">{g.po_number}</span>
                        ) : <span className="text-muted-foreground">-</span>}
                      </td>
                      <td className="text-muted-foreground">{new Date(g.created_at).toLocaleDateString()}</td>
                      <td>
                        {dueStr ? (
                          <span className={isOverdue ? 'text-destructive font-semibold' : 'text-muted-foreground'}>
                            {new Date(dueStr).toLocaleDateString()} {isOverdue ? '(Overdue)' : ''}
                          </span>
                        ) : '-'}
                      </td>
                      <td className="text-right font-semibold tabular-nums">{currencySymbol}{Number(g.total_amount).toFixed(2)}</td>
                      <td className="text-right text-emerald-600 tabular-nums">{currencySymbol}{Number(g.paid_amount || 0).toFixed(2)}</td>
                      <td className="text-right font-bold tabular-nums">{currencySymbol}{bal.toFixed(2)}</td>
                      <td className="text-center">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                          g.payment_status === 'Paid' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                          g.payment_status === 'Partial' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                          'bg-red-50 text-red-700 border-red-200'
                        }`}>
                          {g.payment_status || 'Unpaid'}
                        </span>
                      </td>
                      <td className="text-right">
                        <div className="flex justify-end gap-1.5">
                          <button onClick={() => setPreviewGrnId(g.id)} className="px-2 py-1 rounded border border-border hover:bg-muted text-foreground inline-flex items-center gap-1" title="View / Print">
                            <FileText className="h-3.5 w-3.5" /> View
                          </button>
                          {g.payment_status !== 'Paid' && (
                            <button onClick={() => handleOpenPayment(g)} className="px-2.5 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 inline-flex items-center gap-1 font-semibold">
                              <DollarSign className="h-3.5 w-3.5" /> Pay
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs text-left whitespace-nowrap win-table">
              <thead>
                <tr>
                  <th>PO Number</th>
                  <th>Vendor</th>
                  <th>Order Date</th>
                  <th>Expected Date</th>
                  <th className="text-center">Receiving Progress</th>
                  <th className="text-right">Total Amount</th>
                  <th className="text-center">Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={8} className="text-center py-8 text-muted-foreground">Loading...</td></tr>
                ) : filteredPos.length === 0 ? (
                  <tr><td colSpan={8} className="text-center py-8 text-muted-foreground">No Purchase Orders yet. Click "New Purchase Order" to create one.</td></tr>
                ) : filteredPos.map((po) => (
                  <tr key={po.id}>
                    <td className="font-semibold text-foreground">{po.po_number}</td>
                    <td>{po.supplier_name}</td>
                    <td className="text-muted-foreground">{new Date(po.created_at).toLocaleDateString()}</td>
                    <td className="text-muted-foreground">{po.expected_date ? new Date(po.expected_date).toLocaleDateString() : '-'}</td>
                    <td className="text-center">
                      <span className="font-medium">{po.total_received_qty || 0} / {po.total_qty || 0}</span>
                      <span className="text-muted-foreground ml-1">({po.item_count} lines)</span>
                    </td>
                    <td className="text-right font-semibold tabular-nums">{currencySymbol}{Number(po.total_amount).toFixed(2)}</td>
                    <td className="text-center">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${poBadgeClass(po.status)}`}>
                        {po.status}
                      </span>
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <button onClick={() => handlePrintPO(po.id)} className="px-2 py-1 rounded border border-border hover:bg-muted inline-flex items-center gap-1" title="Print PO">
                          <Printer className="h-3.5 w-3.5" />
                        </button>
                        {(po.status === 'Draft' || po.status === 'Pending') && (
                          <button onClick={() => handleUpdatePoStatus(po.id, 'Approved')} className="px-2.5 py-1 rounded border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 inline-flex items-center gap-1 font-semibold">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                          </button>
                        )}
                        {['Pending', 'Approved', 'Partial'].includes(po.status) && (
                          <button onClick={() => handleReceiveFromPO(po.id)} className="px-2.5 py-1 rounded bg-primary text-primary-foreground hover:bg-primary/90 inline-flex items-center gap-1 font-semibold">
                            <PackageCheck className="h-3.5 w-3.5" /> Receive to GRN
                          </button>
                        )}
                        {['Draft', 'Cancelled'].includes(po.status) && (
                          <button onClick={() => handleDeletePo(po.id)} className="px-2 py-1 rounded text-destructive hover:bg-red-50" title="Delete PO">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Create GRN / Receive Stock Modal */}
      {isCreatingGrn && createPortal(
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-card w-full max-w-4xl max-h-[92vh] rounded-lg border border-border shadow-2xl flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-border flex justify-between items-center bg-muted/30 shrink-0">
              <div>
                <h2 className="text-lg font-bold">{grnForm.po_id ? 'Receive Items Against PO (GRN)' : 'New Direct GRN / Vendor Bill'}</h2>
                <p className="text-xs text-muted-foreground">Stock levels, average/last purchase cost, and vendor payables will update upon completion.</p>
              </div>
              <button onClick={() => setIsCreatingGrn(false)} className="p-1.5 rounded-md hover:bg-muted"><X className="h-4 w-4" /></button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-5 custom-scrollbar">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Vendor *</label>
                  <select
                    required
                    disabled={!!grnForm.po_id}
                    value={grnForm.supplier_id}
                    onChange={(e) => handleGrnSupplierChange(e.target.value)}
                    className="w-full h-9 px-3 rounded-md border border-input bg-background text-xs disabled:opacity-70"
                  >
                    <option value="">Select Vendor</option>
                    {suppliers.map(s => <option key={s.id} value={s.id}>{s.company_name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Receiving Warehouse *</label>
                  <select
                    value={grnForm.warehouse_id}
                    onChange={(e) => setGrnForm({ ...grnForm, warehouse_id: e.target.value })}
                    className="w-full h-9 px-3 rounded-md border border-input bg-background text-xs"
                  >
                    {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Bill / GRN Reference *</label>
                  <input
                    type="text"
                    required
                    value={grnForm.reference_number}
                    onChange={(e) => setGrnForm({ ...grnForm, reference_number: e.target.value })}
                    className="w-full h-9 px-3 rounded-md border border-input bg-background text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Payment Terms</label>
                  <select
                    value={grnForm.payment_terms}
                    onChange={(e) => handleGrnTermsChange(e.target.value)}
                    className="w-full h-9 px-3 rounded-md border border-input bg-background text-xs"
                  >
                    {Object.keys(TERMS_DAYS).map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Bill Due Date</label>
                  <input
                    type="date"
                    value={grnForm.due_date}
                    onChange={(e) => setGrnForm({ ...grnForm, due_date: e.target.value })}
                    className="w-full h-9 px-3 rounded-md border border-input bg-background text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Notes</label>
                  <input
                    type="text"
                    value={grnForm.notes}
                    onChange={(e) => setGrnForm({ ...grnForm, notes: e.target.value })}
                    placeholder="Invoice / delivery remarks"
                    className="w-full h-9 px-3 rounded-md border border-input bg-background text-xs"
                  />
                </div>
              </div>

              {!grnForm.po_id && (
                <form onSubmit={handleAddGrnItem} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end bg-muted/40 p-3 rounded-md border border-border">
                  <div className="md:col-span-6">
                    <label className="block text-xs font-semibold mb-1">Product</label>
                    <select value={selectedProduct} onChange={handleProductSelect} className="w-full h-9 px-3 rounded-md border border-input bg-white text-xs" required>
                      <option value="">Select Product</option>
                      {products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.sku || 'No SKU'}) - Stock: {p.stock}</option>)}
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold mb-1">Qty</label>
                    <input type="number" min="1" value={itemForm.quantity} onChange={(e) => setItemForm({ ...itemForm, quantity: parseInt(e.target.value) || 1 })} className="w-full h-9 px-3 rounded-md border border-input bg-white text-xs" required />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold mb-1">Unit Cost</label>
                    <input type="number" step="0.01" min="0" value={itemForm.purchase_price} onChange={(e) => setItemForm({ ...itemForm, purchase_price: parseFloat(e.target.value) || 0 })} className="w-full h-9 px-3 rounded-md border border-input bg-white text-xs" required />
                  </div>
                  <div className="md:col-span-2">
                    <button type="submit" className="w-full h-9 btn-secondary text-xs">Add Line</button>
                  </div>
                </form>
              )}

              <div className="border border-border rounded-md overflow-hidden">
                <table className="w-full text-xs text-left win-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th className="text-center w-28">Quantity</th>
                      <th className="text-right w-32">Unit Cost</th>
                      <th className="text-right w-32">Line Total</th>
                      <th className="w-16"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {grnItems.length === 0 ? (
                      <tr><td colSpan={5} className="text-center py-6 text-muted-foreground">No items added yet.</td></tr>
                    ) : grnItems.map((it, idx) => (
                      <tr key={idx}>
                        <td className="font-medium">{it.name}</td>
                        <td className="text-center">
                          <input
                            type="number"
                            min="1"
                            max={it.max_qty || undefined}
                            value={it.quantity}
                            onChange={(e) => {
                              const qty = Math.max(1, parseInt(e.target.value) || 1);
                              setGrnItems(prev => prev.map((row, i) => i === idx ? { ...row, quantity: qty, total: qty * Number(row.purchase_price) } : row));
                            }}
                            className="w-20 h-7 px-2 text-center rounded border border-input bg-white text-xs"
                          />
                        </td>
                        <td className="text-right">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={it.purchase_price}
                            onChange={(e) => {
                              const price = parseFloat(e.target.value) || 0;
                              setGrnItems(prev => prev.map((row, i) => i === idx ? { ...row, purchase_price: price, total: Number(row.quantity) * price } : row));
                            }}
                            className="w-24 h-7 px-2 text-right rounded border border-input bg-white text-xs"
                          />
                        </td>
                        <td className="text-right font-semibold tabular-nums">{currencySymbol}{Number(it.total).toFixed(2)}</td>
                        <td className="text-right">
                          <button type="button" onClick={() => setGrnItems(grnItems.filter((_, i) => i !== idx))} className="text-destructive hover:underline text-xs">Remove</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-border bg-muted/20 flex items-center justify-between shrink-0">
              <div className="text-base font-bold">
                Grand Total: <span className="text-primary">{currencySymbol}{grnItems.reduce((a, b) => a + Number(b.total), 0).toFixed(2)}</span>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setIsCreatingGrn(false)} className="px-4 h-9 btn-secondary text-xs">Cancel</button>
                <button type="button" onClick={handleSubmitGRN} className="px-5 h-9 btn-primary text-xs">Complete & Receive Stock</button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Create Purchase Order Modal */}
      {isCreatingPo && createPortal(
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-card w-full max-w-4xl max-h-[92vh] rounded-lg border border-border shadow-2xl flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-border flex justify-between items-center bg-muted/30 shrink-0">
              <div>
                <h2 className="text-lg font-bold">New Purchase Order (PO)</h2>
                <p className="text-xs text-muted-foreground">Create an order for your vendor before stock arrives.</p>
              </div>
              <button onClick={() => setIsCreatingPo(false)} className="p-1.5 rounded-md hover:bg-muted"><X className="h-4 w-4" /></button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-5 custom-scrollbar">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Vendor *</label>
                  <select required value={poForm.supplier_id} onChange={(e) => setPoForm({ ...poForm, supplier_id: e.target.value })} className="w-full h-9 px-3 rounded-md border border-input bg-background text-xs">
                    <option value="">Select Vendor</option>
                    {suppliers.map(s => <option key={s.id} value={s.id}>{s.company_name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">PO Number *</label>
                  <input type="text" required value={poForm.po_number} onChange={(e) => setPoForm({ ...poForm, po_number: e.target.value })} className="w-full h-9 px-3 rounded-md border border-input bg-background text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Expected Delivery</label>
                  <input type="date" value={poForm.expected_date} onChange={(e) => setPoForm({ ...poForm, expected_date: e.target.value })} className="w-full h-9 px-3 rounded-md border border-input bg-background text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Initial Status</label>
                  <select value={poForm.status} onChange={(e) => setPoForm({ ...poForm, status: e.target.value })} className="w-full h-9 px-3 rounded-md border border-input bg-background text-xs">
                    <option value="Draft">Draft</option>
                    <option value="Pending">Pending Approval</option>
                    <option value="Approved">Approved / Sent</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Order Notes</label>
                <input type="text" value={poForm.notes} onChange={(e) => setPoForm({ ...poForm, notes: e.target.value })} placeholder="Delivery instructions or reference" className="w-full h-9 px-3 rounded-md border border-input bg-background text-xs" />
              </div>

              <form onSubmit={handleAddPoItem} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end bg-muted/40 p-3 rounded-md border border-border">
                <div className="md:col-span-6">
                  <label className="block text-xs font-semibold mb-1">Product</label>
                  <select value={poSelectedProduct} onChange={handlePoProductSelect} className="w-full h-9 px-3 rounded-md border border-input bg-white text-xs" required>
                    <option value="">Select Product</option>
                    {products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.sku || 'No SKU'}) - Stock: {p.stock}</option>)}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Order Qty</label>
                  <input type="number" min="1" value={poItemForm.quantity} onChange={(e) => setPoItemForm({ ...poItemForm, quantity: parseInt(e.target.value) || 1 })} className="w-full h-9 px-3 rounded-md border border-input bg-white text-xs" required />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Est. Unit Cost</label>
                  <input type="number" step="0.01" min="0" value={poItemForm.purchase_price} onChange={(e) => setPoItemForm({ ...poItemForm, purchase_price: parseFloat(e.target.value) || 0 })} className="w-full h-9 px-3 rounded-md border border-input bg-white text-xs" required />
                </div>
                <div className="md:col-span-2">
                  <button type="submit" className="w-full h-9 btn-secondary text-xs">Add Line</button>
                </div>
              </form>

              <div className="border border-border rounded-md overflow-hidden">
                <table className="w-full text-xs text-left win-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th className="text-center">Qty</th>
                      <th className="text-right">Unit Cost</th>
                      <th className="text-right">Total</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {poItems.length === 0 ? (
                      <tr><td colSpan={5} className="text-center py-6 text-muted-foreground">No items added to PO yet.</td></tr>
                    ) : poItems.map((it, idx) => (
                      <tr key={idx}>
                        <td className="font-medium">{it.name}</td>
                        <td className="text-center">{it.quantity}</td>
                        <td className="text-right">{currencySymbol}{Number(it.purchase_price).toFixed(2)}</td>
                        <td className="text-right font-semibold">{currencySymbol}{Number(it.total).toFixed(2)}</td>
                        <td className="text-right">
                          <button type="button" onClick={() => setPoItems(poItems.filter((_, i) => i !== idx))} className="text-destructive hover:underline">Remove</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-border bg-muted/20 flex items-center justify-between shrink-0">
              <div className="text-base font-bold">
                PO Total: <span className="text-primary">{currencySymbol}{poItems.reduce((a, b) => a + Number(b.total), 0).toFixed(2)}</span>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setIsCreatingPo(false)} className="px-4 h-9 btn-secondary text-xs">Cancel</button>
                <button type="button" onClick={handleSubmitPO} className="px-5 h-9 btn-primary text-xs">Create Purchase Order</button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Bill Payment Modal */}
      {isPaymentModalOpen && activeGrn && createPortal(
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[9999] p-4">
          <div className="bg-card p-6 rounded-lg shadow-xl border border-border w-full max-w-md relative">
            <button onClick={() => setIsPaymentModalOpen(false)} className="absolute top-4 right-4 text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
            <h2 className="text-lg font-bold mb-1">Pay Vendor Bill</h2>
            <p className="text-xs text-muted-foreground mb-4">
              Bill <strong className="text-foreground">{activeGrn.reference_number}</strong> · {activeGrn.supplier_name}
            </p>

            <div className="bg-muted/40 p-3 rounded-md border border-border mb-4 flex justify-between items-center text-xs">
              <div>
                <div className="text-muted-foreground">Bill Total</div>
                <div className="font-semibold">{currencySymbol}{Number(activeGrn.total_amount).toFixed(2)}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Paid</div>
                <div className="font-semibold text-emerald-600">{currencySymbol}{Number(activeGrn.paid_amount || 0).toFixed(2)}</div>
              </div>
              <div className="text-right">
                <div className="text-muted-foreground">Balance Due</div>
                <div className="font-bold text-destructive text-sm">{currencySymbol}{(Number(activeGrn.total_amount) - Number(activeGrn.paid_amount || 0)).toFixed(2)}</div>
              </div>
            </div>

            <form onSubmit={handlePaymentSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Payment Amount *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={(Number(activeGrn.total_amount) - Number(activeGrn.paid_amount || 0)).toFixed(2)}
                    value={paymentForm.amount}
                    onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                    className="w-full h-9 px-3 rounded-md border border-input bg-background font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Payment Date *</label>
                  <input
                    type="date"
                    value={paymentForm.payment_date}
                    onChange={(e) => setPaymentForm({ ...paymentForm, payment_date: e.target.value })}
                    className="w-full h-9 px-3 rounded-md border border-input bg-background"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Method *</label>
                  <select value={paymentForm.payment_method} onChange={(e) => setPaymentForm({ ...paymentForm, payment_method: e.target.value })} className="w-full h-9 px-3 rounded-md border border-input bg-background">
                    <option>Cash</option>
                    <option>Bank Transfer</option>
                    <option>Cheque</option>
                    <option>Card</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Reference / Cheque #</label>
                  <input type="text" value={paymentForm.reference_number} onChange={(e) => setPaymentForm({ ...paymentForm, reference_number: e.target.value })} className="w-full h-9 px-3 rounded-md border border-input bg-background" />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Notes</label>
                <textarea value={paymentForm.notes} onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })} className="w-full p-2.5 rounded-md border border-input bg-background min-h-[60px]" />
              </div>
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setIsPaymentModalOpen(false)} className="flex-1 h-9 btn-secondary">Cancel</button>
                <button type="submit" className="flex-1 h-9 btn-primary bg-emerald-600 hover:bg-emerald-700">Record Payment</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {previewGrnId && <GRNPreviewModal grnId={previewGrnId} onClose={() => setPreviewGrnId(null)} />}
    </div>
  );
};

export default GRN;
