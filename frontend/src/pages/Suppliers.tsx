import { useDialogStore } from '../store/dialogStore';
import { useSettingsStore } from '../store/settingsStore';
import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus, Edit, Trash2, Search, FileText, DollarSign, Printer,
  ExternalLink, Clock, AlertTriangle, CheckSquare, X
} from 'lucide-react';
import api from '../api/axios';
import GRNPreviewModal from '../components/modals/GRNPreviewModal';

const PAYMENT_TERMS = ['Due on Receipt', 'Net 7', 'Net 15', 'Net 30', 'Net 45', 'Net 60', 'Net 90'];

const Suppliers = () => {
  const [activeTab, setActiveTab] = useState<'vendors' | 'aging' | 'bills'>('vendors');
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [agingData, setAgingData] = useState<any>({
    summary: { current: 0, days_1_30: 0, days_31_60: 0, days_61_90: 0, days_90_plus: 0, total: 0, billCount: 0 },
    bySupplier: [],
    openBills: [],
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [vendorFilter, setVendorFilter] = useState<'all' | 'balance' | 'overdue'>('all');
  const { currencySymbol } = useSettingsStore();

  // Add/Edit Supplier Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formData, setFormData] = useState({
    company_name: '',
    contact_person: '',
    phone: '',
    email: '',
    address: '',
    payment_terms: 'Net 30',
    credit_limit: '0',
    tax_id: '',
    notes: '',
  });

  // Ledger & Pay Bills Modal
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [activeSupplier, setActiveSupplier] = useState<any>(null);
  const [ledgerData, setLedgerData] = useState<any[]>([]);
  const [supplierBills, setSupplierBills] = useState<any[]>([]);
  const [billAllocations, setBillAllocations] = useState<Record<number, string>>({});
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');

  const [previewGrnId, setPreviewGrnId] = useState<number | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [supRes, agingRes] = await Promise.all([
        api.get('/suppliers'),
        api.get('/suppliers/ap-aging'),
      ]);
      setSuppliers(supRes.data);
      setAgingData(agingRes.data);
    } catch (error) {
      console.error('Failed to fetch vendor data', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingId) {
        await api.put(`/suppliers/${editingId}`, formData);
      } else {
        await api.post('/suppliers', formData);
      }
      setIsModalOpen(false);
      resetForm();
      fetchData();
    } catch (error: any) {
      useDialogStore.getState().alert('Message', error.response?.data?.message || 'Failed to save vendor');
    }
  };

  const handleEdit = (sup: any) => {
    setFormData({
      company_name: sup.company_name,
      contact_person: sup.contact_person || '',
      phone: sup.phone || '',
      email: sup.email || '',
      address: sup.address || '',
      payment_terms: sup.payment_terms || 'Net 30',
      credit_limit: String(sup.credit_limit || 0),
      tax_id: sup.tax_id || '',
      notes: sup.notes || '',
    });
    setEditingId(sup.id);
    setIsModalOpen(true);
  };

  const handleDelete = async (id: number) => {
    if (!await useDialogStore.getState().confirm('Confirm', 'Delete this vendor?')) return;
    try {
      await api.delete(`/suppliers/${id}`);
      fetchData();
    } catch (error: any) {
      useDialogStore.getState().alert('Message', error.response?.data?.message || 'Failed to delete');
    }
  };

  const resetForm = () => {
    setFormData({
      company_name: '', contact_person: '', phone: '', email: '', address: '',
      payment_terms: 'Net 30', credit_limit: '0', tax_id: '', notes: '',
    });
    setEditingId(null);
  };

  const handleOpenLedger = async (sup: any, preselectBillId?: number) => {
    setActiveSupplier(sup);
    try {
      const [ledgerRes, billsRes] = await Promise.all([
        api.get(`/suppliers/${sup.id}/ledger`),
        api.get(`/suppliers/${sup.id}/bills`),
      ]);
      setLedgerData(ledgerRes.data);
      const openOnly = (billsRes.data || []).filter((b: any) => Number(b.balance_due) > 0.005);
      setSupplierBills(openOnly);

      const initAlloc: Record<number, string> = {};
      if (preselectBillId) {
        const target = openOnly.find((b: any) => b.id === preselectBillId);
        if (target) {
          initAlloc[target.id] = Number(target.balance_due).toFixed(2);
          setPaymentAmount(Number(target.balance_due).toFixed(2));
        }
      } else {
        setPaymentAmount('');
      }
      setBillAllocations(initAlloc);
      setPaymentRef(`PAY-${Date.now().toString().slice(-6)}`);
      setPaymentDate(new Date().toISOString().slice(0, 10));
      setPaymentNotes('');
      setLedgerOpen(true);
    } catch (e) {
      useDialogStore.getState().alert('Error', 'Failed to load vendor ledger & bills');
    }
  };

  const toggleBillSelection = (bill: any) => {
    const next = { ...billAllocations };
    if (next[bill.id] !== undefined) {
      delete next[bill.id];
    } else {
      next[bill.id] = Number(bill.balance_due).toFixed(2);
    }
    setBillAllocations(next);
    const total = Object.values(next).reduce((acc, v) => acc + (parseFloat(v) || 0), 0);
    setPaymentAmount(total > 0 ? total.toFixed(2) : '');
  };

  const handleAllocationChange = (billId: number, val: string) => {
    const next = { ...billAllocations, [billId]: val };
    setBillAllocations(next);
    const total = Object.values(next).reduce((acc, v) => acc + (parseFloat(v) || 0), 0);
    setPaymentAmount(total > 0 ? total.toFixed(2) : '');
  };

  const handleAutoAllocateFIFO = () => {
    let remaining = parseFloat(paymentAmount) || 0;
    if (remaining <= 0) return;
    // Sort oldest due first
    const sorted = [...supplierBills].sort((a, b) => new Date(a.effective_due_date).getTime() - new Date(b.effective_due_date).getTime());
    const next: Record<number, string> = {};
    for (const bill of sorted) {
      if (remaining <= 0) break;
      const bal = Number(bill.balance_due);
      const apply = Math.min(remaining, bal);
      if (apply > 0) {
        next[bill.id] = apply.toFixed(2);
        remaining -= apply;
      }
    }
    setBillAllocations(next);
  };

  const handleMakePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(paymentAmount);
    if (!amt || amt <= 0) return useDialogStore.getState().alert('Error', 'Enter a valid payment amount');

    const allocations = Object.entries(billAllocations)
      .map(([grn_id, amount]) => ({ grn_id: Number(grn_id), amount: parseFloat(amount) || 0 }))
      .filter(a => a.amount > 0);

    try {
      await api.post(`/suppliers/${activeSupplier.id}/payments`, {
        amount: amt,
        payment_method: paymentMethod,
        payment_date: paymentDate,
        reference_number: paymentRef,
        notes: paymentNotes,
        allocations: allocations.length > 0 ? allocations : undefined,
      });
      useDialogStore.getState().alert('Success', 'Vendor payment recorded successfully');
      setPaymentAmount('');
      setPaymentRef(`PAY-${Date.now().toString().slice(-6)}`);
      setPaymentNotes('');
      setBillAllocations({});

      const [ledgerRes, billsRes] = await Promise.all([
        api.get(`/suppliers/${activeSupplier.id}/ledger`),
        api.get(`/suppliers/${activeSupplier.id}/bills`),
      ]);
      setLedgerData(ledgerRes.data);
      setSupplierBills((billsRes.data || []).filter((b: any) => Number(b.balance_due) > 0.005));
      await fetchData();
      setActiveSupplier((prev: any) => prev ? { ...prev, outstanding_balance: Math.max(0, Number(prev.outstanding_balance) - amt) } : null);
    } catch (e: any) {
      useDialogStore.getState().alert('Error', e.response?.data?.message || 'Failed to process payment');
    }
  };

  const handlePrintVoucher = (row: any) => {
    const printHtml = `
      <html><head><title>Payment Voucher</title>
      <style>
        body { font-family: system-ui, sans-serif; padding: 28px; max-width: 720px; margin: 0 auto; color: #0f172a; }
        .header { text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 20px; }
        .row { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 14px; }
        .label { font-weight: 600; color: #475569; }
        .amount { font-size: 22px; font-weight: 700; margin-top: 20px; text-align: right; border-top: 1px solid #cbd5e1; padding-top: 12px; }
      </style></head><body>
        <div class="header"><h2 style="margin:0;">VENDOR PAYMENT VOUCHER</h2></div>
        <div class="row"><div class="label">Date:</div><div>${new Date(row.date).toLocaleString()}</div></div>
        <div class="row"><div class="label">Vendor:</div><div>${activeSupplier?.company_name}</div></div>
        <div class="row"><div class="label">Reference No:</div><div>${row.ref || 'N/A'}</div></div>
        ${row.grn_ref ? `<div class="row"><div class="label">Applied to Bill (GRN):</div><div>${row.grn_ref}</div></div>` : ''}
        <div class="row"><div class="label">Notes:</div><div>${row.notes || 'N/A'}</div></div>
        <div class="amount">Total Paid: ${currencySymbol}${Number(row.amount).toFixed(2)}</div>
        <div style="margin-top: 60px; display: flex; justify-content: space-between;">
          <div style="border-top: 1px solid #0f172a; padding-top: 6px; width: 200px; text-align: center; font-size: 12px;">Authorized By</div>
          <div style="border-top: 1px solid #0f172a; padding-top: 6px; width: 200px; text-align: center; font-size: 12px;">Received By</div>
        </div>
      </body></html>
    `;
    const win = window.open('', '_blank');
    if (win) {
      win.document.write(printHtml);
      win.document.close();
      setTimeout(() => { win.print(); }, 250);
    }
  };

  const totalPayables = suppliers.reduce((sum, s) => sum + Number(s.outstanding_balance || 0), 0);
  const totalOverdue = suppliers.reduce((sum, s) => sum + Number(s.overdue_balance || 0), 0);

  const filteredSuppliers = suppliers.filter(s => {
    const matchesSearch =
      s.company_name.toLowerCase().includes(search.toLowerCase()) ||
      (s.contact_person && s.contact_person.toLowerCase().includes(search.toLowerCase()));
    if (vendorFilter === 'balance') return matchesSearch && Number(s.outstanding_balance) > 0;
    if (vendorFilter === 'overdue') return matchesSearch && Number(s.overdue_balance) > 0;
    return matchesSearch;
  });

  // Compute running balance for active supplier ledger
  let runningBal = 0;
  const ledgerWithBalance = ledgerData.map((row) => {
    if (row.type === 'GRN') runningBal += Number(row.amount);
    else runningBal -= Number(row.amount);
    return { ...row, runningBalance: runningBal };
  });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Vendors & Accounts Payable</h1>
          <p className="text-xs text-muted-foreground">QuickBooks-style vendor management, AP aging buckets, and multi-bill payments</p>
        </div>
        <button onClick={() => { resetForm(); setIsModalOpen(true); }} className="flex items-center btn-primary px-4 h-9 text-xs">
          <Plus className="h-4 w-4 mr-1.5" /> Add Vendor
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-card border border-border rounded-md p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Total Accounts Payable</div>
          <div className="text-xl font-bold mt-1 text-foreground tabular-nums">{currencySymbol}{totalPayables.toFixed(2)}</div>
        </div>
        <div className="bg-card border border-destructive/30 bg-destructive/5 rounded-md p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-destructive flex items-center gap-1">
            <AlertTriangle className="h-3.5 w-3.5" /> Overdue Payables
          </div>
          <div className="text-xl font-bold mt-1 text-destructive tabular-nums">{currencySymbol}{totalOverdue.toFixed(2)}</div>
        </div>
        <div className="bg-card border border-border rounded-md p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Open Unpaid Bills</div>
          <div className="text-xl font-bold mt-1">{agingData.summary?.billCount || 0}</div>
        </div>
        <div className="bg-card border border-border rounded-md p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Active Vendors</div>
          <div className="text-xl font-bold mt-1">{suppliers.length}</div>
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex gap-1 bg-muted p-1 rounded-md w-fit">
          <button
            onClick={() => setActiveTab('vendors')}
            className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors ${activeTab === 'vendors' ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
          >
            Vendors ({suppliers.length})
          </button>
          <button
            onClick={() => setActiveTab('aging')}
            className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors ${activeTab === 'aging' ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
          >
            AP Aging Summary
          </button>
          <button
            onClick={() => setActiveTab('bills')}
            className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors ${activeTab === 'bills' ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
          >
            Unpaid Bills ({agingData.openBills?.length || 0})
          </button>
        </div>

        <div className="flex gap-2 items-center">
          <div className="relative w-56">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search vendors or bills..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-8 w-full rounded-md border border-border bg-white pl-8 pr-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          {activeTab === 'vendors' && (
            <select
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value as any)}
              className="h-8 rounded-md border border-border bg-white px-2.5 text-xs"
            >
              <option value="all">All Vendors</option>
              <option value="balance">With Balance</option>
              <option value="overdue">Overdue Only</option>
            </select>
          )}
        </div>
      </div>

      {/* Tab 1: Vendors Directory */}
      {activeTab === 'vendors' && (
        <div className="rounded-md border border-border bg-card shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left whitespace-nowrap win-table">
              <thead>
                <tr>
                  <th>Vendor / Company</th>
                  <th>Contact Person</th>
                  <th>Phone / Email</th>
                  <th>Terms</th>
                  <th className="text-center">Open Bills</th>
                  <th className="text-right">Overdue</th>
                  <th className="text-right">Balance Due</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={8} className="text-center py-8 text-muted-foreground">Loading...</td></tr>
                ) : filteredSuppliers.length === 0 ? (
                  <tr><td colSpan={8} className="text-center py-8 text-muted-foreground">No vendors found.</td></tr>
                ) : filteredSuppliers.map((s) => (
                  <tr key={s.id}>
                    <td className="font-semibold text-foreground">{s.company_name}</td>
                    <td>{s.contact_person || '-'}</td>
                    <td className="text-muted-foreground">
                      <div>{s.phone || '-'}</div>
                      {s.email && <div className="text-[11px]">{s.email}</div>}
                    </td>
                    <td>
                      <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[11px] font-medium">
                        {s.payment_terms || 'Net 30'}
                      </span>
                    </td>
                    <td className="text-center font-semibold">{s.open_bills_count || 0}</td>
                    <td className="text-right tabular-nums">
                      <span className={Number(s.overdue_balance) > 0 ? 'text-destructive font-semibold' : 'text-muted-foreground'}>
                        {currencySymbol}{Number(s.overdue_balance || 0).toFixed(2)}
                      </span>
                    </td>
                    <td className="text-right font-bold tabular-nums">
                      <span className={Number(s.outstanding_balance) > 0 ? 'text-foreground' : 'text-emerald-600'}>
                        {currencySymbol}{Number(s.outstanding_balance || 0).toFixed(2)}
                      </span>
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <button onClick={() => handleOpenLedger(s)} className="px-2.5 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 inline-flex items-center gap-1 font-semibold" title="Ledger & Pay Bills">
                          <DollarSign className="h-3.5 w-3.5" /> Pay / Ledger
                        </button>
                        <button onClick={() => handleEdit(s)} className="p-1.5 rounded border border-border text-blue-600 hover:bg-blue-50" title="Edit"><Edit className="h-3.5 w-3.5" /></button>
                        <button onClick={() => handleDelete(s.id)} className="p-1.5 rounded border border-border text-destructive hover:bg-red-50" title="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: QuickBooks AP Aging Summary */}
      {activeTab === 'aging' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Current', val: agingData.summary?.current, color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
              { label: '1 - 30 Days', val: agingData.summary?.days_1_30, color: 'text-amber-700 bg-amber-50 border-amber-200' },
              { label: '31 - 60 Days', val: agingData.summary?.days_31_60, color: 'text-orange-700 bg-orange-50 border-orange-200' },
              { label: '61 - 90 Days', val: agingData.summary?.days_61_90, color: 'text-red-600 bg-red-50 border-red-200' },
              { label: '90+ Days', val: agingData.summary?.days_90_plus, color: 'text-red-800 bg-red-100 border-red-300' },
              { label: 'Total Aging AP', val: agingData.summary?.total, color: 'text-foreground bg-card border-border' },
            ].map((b, i) => (
              <div key={i} className={`border rounded-md p-3.5 shadow-sm ${b.color}`}>
                <div className="text-[11px] font-semibold uppercase tracking-wider opacity-80">{b.label}</div>
                <div className="text-base font-bold mt-1 tabular-nums">{currencySymbol}{Number(b.val || 0).toFixed(2)}</div>
              </div>
            ))}
          </div>

          <div className="rounded-md border border-border bg-card shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left whitespace-nowrap win-table">
                <thead>
                  <tr>
                    <th>Vendor</th>
                    <th>Terms</th>
                    <th className="text-right">Current</th>
                    <th className="text-right">1 - 30 Days</th>
                    <th className="text-right">31 - 60 Days</th>
                    <th className="text-right">61 - 90 Days</th>
                    <th className="text-right">90+ Days</th>
                    <th className="text-right">Total Due</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(agingData.bySupplier || []).length === 0 ? (
                    <tr><td colSpan={9} className="text-center py-8 text-muted-foreground">No open payables! All vendor bills are paid.</td></tr>
                  ) : agingData.bySupplier.map((row: any) => {
                    const supObj = suppliers.find(s => s.id === row.supplier_id) || { id: row.supplier_id, company_name: row.supplier_name, outstanding_balance: row.total };
                    return (
                      <tr key={row.supplier_id}>
                        <td className="font-semibold text-foreground">{row.supplier_name} <span className="text-muted-foreground font-normal">({row.billCount} bills)</span></td>
                        <td>{row.payment_terms}</td>
                        <td className="text-right tabular-nums">{currencySymbol}{Number(row.current).toFixed(2)}</td>
                        <td className="text-right tabular-nums">{currencySymbol}{Number(row.days_1_30).toFixed(2)}</td>
                        <td className="text-right tabular-nums text-amber-700">{currencySymbol}{Number(row.days_31_60).toFixed(2)}</td>
                        <td className="text-right tabular-nums text-orange-700">{currencySymbol}{Number(row.days_61_90).toFixed(2)}</td>
                        <td className="text-right tabular-nums text-destructive font-semibold">{currencySymbol}{Number(row.days_90_plus).toFixed(2)}</td>
                        <td className="text-right font-bold tabular-nums">{currencySymbol}{Number(row.total).toFixed(2)}</td>
                        <td className="text-right">
                          <button onClick={() => handleOpenLedger(supObj)} className="px-2.5 py-1 rounded bg-primary text-primary-foreground hover:bg-primary/90 font-semibold">
                            Pay Bills
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Unpaid Bills */}
      {activeTab === 'bills' && (
        <div className="rounded-md border border-border bg-card shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left whitespace-nowrap win-table">
              <thead>
                <tr>
                  <th>Bill / GRN Ref</th>
                  <th>Vendor</th>
                  <th>Bill Date</th>
                  <th>Due Date</th>
                  <th className="text-center">Aging</th>
                  <th className="text-right">Bill Total</th>
                  <th className="text-right">Paid</th>
                  <th className="text-right">Balance Due</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {(agingData.openBills || []).filter((b: any) =>
                  b.reference_number.toLowerCase().includes(search.toLowerCase()) ||
                  b.supplier_name.toLowerCase().includes(search.toLowerCase())
                ).length === 0 ? (
                  <tr><td colSpan={9} className="text-center py-8 text-muted-foreground">No unpaid bills found.</td></tr>
                ) : agingData.openBills.filter((b: any) =>
                  b.reference_number.toLowerCase().includes(search.toLowerCase()) ||
                  b.supplier_name.toLowerCase().includes(search.toLowerCase())
                ).map((b: any) => {
                  const dpd = Number(b.days_past_due || 0);
                  const supObj = suppliers.find(s => s.id === b.supplier_id) || { id: b.supplier_id, company_name: b.supplier_name, outstanding_balance: b.balance_due };
                  return (
                    <tr key={b.id}>
                      <td className="font-semibold">
                        <button onClick={() => setPreviewGrnId(b.id)} className="text-primary hover:underline inline-flex items-center gap-1">
                          {b.reference_number} <ExternalLink className="h-3 w-3" />
                        </button>
                      </td>
                      <td>{b.supplier_name}</td>
                      <td className="text-muted-foreground">{new Date(b.bill_date).toLocaleDateString()}</td>
                      <td className="text-muted-foreground">{new Date(b.due_date).toLocaleDateString()}</td>
                      <td className="text-center">
                        {dpd <= 0 ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">Current</span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-red-50 text-destructive border border-red-200 text-[11px] font-semibold inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" /> {dpd}d overdue
                          </span>
                        )}
                      </td>
                      <td className="text-right tabular-nums">{currencySymbol}{Number(b.total_amount).toFixed(2)}</td>
                      <td className="text-right text-emerald-600 tabular-nums">{currencySymbol}{Number(b.paid_amount).toFixed(2)}</td>
                      <td className="text-right font-bold tabular-nums">{currencySymbol}{Number(b.balance_due).toFixed(2)}</td>
                      <td className="text-right">
                        <button onClick={() => handleOpenLedger(supObj, b.id)} className="px-3 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 font-semibold">
                          Pay Bill
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add/Edit Vendor Modal */}
      {isModalOpen && createPortal(
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[9999] p-4">
          <div className="bg-white p-6 rounded-lg shadow-2xl border border-border w-full max-w-lg relative">
            <button onClick={() => setIsModalOpen(false)} className="absolute top-4 right-4 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
            <h2 className="text-lg font-bold mb-4 text-foreground">{editingId ? 'Edit Vendor' : 'Add New Vendor'}</h2>
            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block font-semibold mb-1">Company / Vendor Name *</label>
                  <input type="text" value={formData.company_name} onChange={(e) => setFormData({ ...formData, company_name: e.target.value })} className="w-full h-9 px-3 rounded-md border border-input bg-background" required />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Contact Person</label>
                  <input type="text" value={formData.contact_person} onChange={(e) => setFormData({ ...formData, contact_person: e.target.value })} className="w-full h-9 px-3 rounded-md border border-input bg-background" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Phone</label>
                  <input type="text" value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} className="w-full h-9 px-3 rounded-md border border-input bg-background" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Email</label>
                  <input type="email" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} className="w-full h-9 px-3 rounded-md border border-input bg-background" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Tax ID / BRN</label>
                  <input type="text" value={formData.tax_id} onChange={(e) => setFormData({ ...formData, tax_id: e.target.value })} className="w-full h-9 px-3 rounded-md border border-input bg-background" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Default Payment Terms</label>
                  <select value={formData.payment_terms} onChange={(e) => setFormData({ ...formData, payment_terms: e.target.value })} className="w-full h-9 px-3 rounded-md border border-input bg-background">
                    {PAYMENT_TERMS.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Credit Limit ({currencySymbol})</label>
                  <input type="number" step="0.01" min="0" value={formData.credit_limit} onChange={(e) => setFormData({ ...formData, credit_limit: e.target.value })} className="w-full h-9 px-3 rounded-md border border-input bg-background" />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold mb-1">Address</label>
                  <textarea value={formData.address} onChange={(e) => setFormData({ ...formData, address: e.target.value })} className="w-full p-2.5 rounded-md border border-input bg-background min-h-[60px]" />
                </div>
              </div>
              <div className="pt-3 flex gap-2 justify-end">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 h-9 btn-secondary">Cancel</button>
                <button type="submit" className="px-5 h-9 btn-primary">{editingId ? 'Update Vendor' : 'Save Vendor'}</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Vendor Ledger & Multi-Bill Payment Modal */}
      {ledgerOpen && activeSupplier && createPortal(
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[9999] p-4">
          <div className="bg-white rounded-lg shadow-2xl border border-border w-full max-w-[95vw] h-[92vh] flex flex-col relative overflow-hidden">
            <div className="px-6 py-3.5 border-b border-border flex justify-between items-center bg-muted/30 shrink-0">
              <div>
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <FileText className="h-4 w-4 text-primary" />
                  Vendor Center: {activeSupplier.company_name}
                </h2>
                <p className="text-xs text-muted-foreground">Terms: {activeSupplier.payment_terms || 'Net 30'} · Running Statement & Bill Allocation</p>
              </div>
              <button onClick={() => setLedgerOpen(false)} className="px-3 py-1.5 rounded-md border border-border hover:bg-muted text-xs font-semibold">Close</button>
            </div>

            <div className="flex-1 min-h-0 overflow-hidden flex flex-col lg:flex-row">
              {/* Left: Running Ledger */}
              <div className="flex-1 min-h-0 border-r border-border overflow-auto p-4 custom-scrollbar">
                <h3 className="font-bold text-sm mb-3">Vendor Statement / Ledger</h3>
                <table className="w-full text-xs text-left win-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type</th>
                      <th>Reference</th>
                      <th>Notes</th>
                      <th className="text-right">Amount</th>
                      <th className="text-right">Running Bal</th>
                      <th className="text-center">Voucher</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledgerWithBalance.length === 0 ? (
                      <tr><td colSpan={7} className="text-center py-6 text-muted-foreground">No transactions yet</td></tr>
                    ) : ledgerWithBalance.map((row, i) => (
                      <tr key={i}>
                        <td className="text-muted-foreground">{new Date(row.date).toLocaleDateString()}</td>
                        <td>
                          <span className={`font-semibold ${row.type === 'GRN' ? 'text-destructive' : 'text-emerald-600'}`}>{row.type === 'GRN' ? 'Bill (GRN)' : 'Payment'}</span>
                          {row.type === 'Payment' && row.grn_ref && <span className="text-[11px] text-muted-foreground ml-1">({row.grn_ref})</span>}
                        </td>
                        <td>
                          {row.type === 'GRN' && row.grn_id ? (
                            <button onClick={() => setPreviewGrnId(row.grn_id)} className="text-primary hover:underline inline-flex items-center gap-1 font-medium">
                              {row.ref} <ExternalLink className="h-3 w-3" />
                            </button>
                          ) : (row.ref || '-')}
                        </td>
                        <td className="text-muted-foreground max-w-[200px] truncate">{row.notes || '-'}</td>
                        <td className="text-right font-semibold tabular-nums">
                          {row.type === 'GRN' ? '+' : '-'}{currencySymbol}{Number(row.amount).toFixed(2)}
                        </td>
                        <td className="text-right font-bold tabular-nums">{currencySymbol}{Number(row.runningBalance).toFixed(2)}</td>
                        <td className="text-center">
                          {row.type === 'Payment' && (
                            <button onClick={() => handlePrintVoucher(row)} className="text-primary hover:text-primary/80 inline-flex items-center" title="Print Payment Voucher">
                              <Printer className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Right: QuickBooks Multi-Bill Pay Panel */}
              <div className="w-full lg:w-[460px] p-5 bg-muted/20 flex flex-col min-h-0 overflow-y-auto custom-scrollbar">
                <div className="bg-white border border-border rounded-md p-4 mb-4 flex justify-between items-center shadow-sm">
                  <div>
                    <div className="text-[11px] text-muted-foreground uppercase tracking-wider font-semibold">Total Balance Due</div>
                    <div className={`text-2xl font-bold tabular-nums ${Number(activeSupplier.outstanding_balance) > 0 ? 'text-destructive' : 'text-emerald-600'}`}>
                      {currencySymbol}{Number(activeSupplier.outstanding_balance || 0).toFixed(2)}
                    </div>
                  </div>
                  <div className="text-right text-xs text-muted-foreground">
                    <div>{supplierBills.length} open bills</div>
                  </div>
                </div>

                {/* Open Bills Selector */}
                <div className="mb-4">
                  <div className="flex justify-between items-center mb-2">
                    <h4 className="font-bold text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                      <CheckSquare className="h-3.5 w-3.5" /> Apply Payment to Open Bills
                    </h4>
                    {supplierBills.length > 0 && paymentAmount && (
                      <button type="button" onClick={handleAutoAllocateFIFO} className="text-[11px] text-primary font-semibold hover:underline">
                        Auto-Allocate (FIFO)
                      </button>
                    )}
                  </div>
                  <div className="bg-white border border-border rounded-md max-h-48 overflow-y-auto divide-y divide-border">
                    {supplierBills.length === 0 ? (
                      <div className="p-3 text-center text-xs text-muted-foreground">No open bills for this vendor.</div>
                    ) : supplierBills.map((b) => {
                      const isChecked = billAllocations[b.id] !== undefined;
                      return (
                        <div key={b.id} className="p-2.5 flex items-center justify-between gap-2 text-xs hover:bg-muted/30">
                          <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleBillSelection(b)}
                              className="rounded border-gray-300 text-primary"
                            />
                            <div className="truncate">
                              <div className="font-semibold text-foreground">{b.reference_number}</div>
                              <div className="text-[11px] text-muted-foreground">
                                Due {new Date(b.effective_due_date).toLocaleDateString()} · Bal: {currencySymbol}{Number(b.balance_due).toFixed(2)}
                              </div>
                            </div>
                          </label>
                          {isChecked && (
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              max={Number(b.balance_due).toFixed(2)}
                              value={billAllocations[b.id]}
                              onChange={(e) => handleAllocationChange(b.id, e.target.value)}
                              className="w-24 h-7 px-2 text-right rounded border border-input bg-background text-xs font-semibold"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <form onSubmit={handleMakePayment} className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">Total Payment Amount *</label>
                      <input type="number" step="0.01" min="0.01" value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} className="w-full h-9 px-3 rounded-md border border-input bg-white font-bold" required />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Payment Date *</label>
                      <input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className="w-full h-9 px-3 rounded-md border border-input bg-white" required />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">Method *</label>
                      <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="w-full h-9 px-3 rounded-md border border-input bg-white">
                        <option>Cash</option>
                        <option>Bank Transfer</option>
                        <option>Cheque</option>
                        <option>Card</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Reference / Cheque #</label>
                      <input type="text" value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} className="w-full h-9 px-3 rounded-md border border-input bg-white" />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Notes</label>
                    <input type="text" value={paymentNotes} onChange={(e) => setPaymentNotes(e.target.value)} placeholder="Optional memo" className="w-full h-9 px-3 rounded-md border border-input bg-white" />
                  </div>
                  <button type="submit" className="w-full h-10 btn-primary bg-emerald-600 hover:bg-emerald-700 mt-2">
                    Record Vendor Payment
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {previewGrnId && <GRNPreviewModal grnId={previewGrnId} onClose={() => setPreviewGrnId(null)} />}
    </div>
  );
};

export default Suppliers;
