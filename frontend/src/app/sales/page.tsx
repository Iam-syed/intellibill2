"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import CustomerCard from "@/components/invoice/CustomerCard";
import ItemsTable from "@/components/invoice/ItemsTable";
import NewCustomerDrawer, { NewCustomerForm } from "@/components/invoice/NewCustomerDrawer";
import NewProductDrawer, { NewProductForm } from "@/components/invoice/NewProductDrawer";
import SummaryPanel from "@/components/invoice/SummaryPanel";
import { InvoiceCustomer, InvoiceProduct, useInvoice } from "@/hooks/useInvoice";
import { openInvoicePdf, PdfCompanySettings, PdfInvoice } from "@/lib/invoicePdf";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api";

const emptyCustomer: NewCustomerForm = { name: "", phone: "", email: "", address: "", gstNumber: "" };
const emptyProduct: NewProductForm = { name: "", category: "", price: "", stock: "", reorderLevel: "10", gstRate: "18", hsnCode: "" };

function inferState(gstNumber?: string) {
  const stateCode = gstNumber?.slice(0, 2);
  const states: Record<string, string> = { "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "27": "Maharashtra", "29": "Karnataka", "33": "Tamil Nadu" };
  return stateCode ? states[stateCode] : undefined;
}

function normalizeCustomer(customer: InvoiceCustomer): InvoiceCustomer {
  return { ...customer, state: customer.state || inferState(customer.gstNumber) };
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function toLocalDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getInvoiceDateKey(value?: string) {
  if (!value) return "";
  if (/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : toLocalDateKey(date);
}

async function loadCompanySettings(token: string | null): Promise<PdfCompanySettings> {
  const response = await fetch(`${API_URL}/settings`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Could not load company settings");
  }

  if (!data.settings) {
    throw new Error("Company settings are required before printing an invoice.");
  }

  return data.settings;
}

export default function SalesPage() {
  const router = useRouter();
  const { state, dispatch, calculation } = useInvoice();
  const [customers, setCustomers] = useState<InvoiceCustomer[]>([]);
  const [products, setProducts] = useState<InvoiceProduct[]>([]);
  type SalesInvoice = {
    _id: string;
    invoiceNumber?: string;
    customer?: { name?: string } | null;
    walkInCustomer?: { name?: string } | null;
    invoiceDate?: string;
    createdAt?: string;
    grandTotal?: number;
    paidAmount?: number;
    balanceAmount?: number;
    paymentStatus?: string;
  };
  const [invoices, setInvoices] = useState<SalesInvoice[]>([]);
  const [salesFilter, setSalesFilter] = useState<"all" | "pending">("all");
  const [dateRange, setDateRange] = useState<"all" | "month" | "custom">("all");
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");
  const [showInvoiceForm, setShowInvoiceForm] = useState(false);
  const [customerQuery, setCustomerQuery] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [highlightedProduct, setHighlightedProduct] = useState(0);
  const [customerForm, setCustomerForm] = useState(emptyCustomer);
  const [productForm, setProductForm] = useState(emptyProduct);
  const [customerDrawerOpen, setCustomerDrawerOpen] = useState(false);
  const [productDrawerOpen, setProductDrawerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [creatingCustomer, setCreatingCustomer] = useState(false);
  const [creatingProduct, setCreatingProduct] = useState(false);
  const [message, setMessage] = useState("");
  const [savedInvoiceId, setSavedInvoiceId] = useState("");
  const [error, setError] = useState("");
  const productInputRef = useRef<HTMLInputElement | null>(null);
  const quantityRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      router.replace("/login");
      return;
    }
    void loadData();
    if (new URLSearchParams(window.location.search).get("create") !== "1") return;
    const frame = window.requestAnimationFrame(() => setShowInvoiceForm(true));
    return () => window.cancelAnimationFrame(frame);
  }, [router]);

  const selectedCustomer = useMemo(() => customers.find((customer) => customer._id === state.customerId), [customers, state.customerId]);
  const todayKey = toLocalDateKey(new Date());
  const currentMonth = todayKey.slice(0, 7);
  const customRangeIncomplete = dateRange === "custom" && (!customStartDate || !customEndDate);
  const customRangeInvalid = dateRange === "custom" && !!customStartDate && !!customEndDate && customEndDate < customStartDate;
  const filteredInvoices = useMemo(() => invoices.filter((invoice) => {
    if (salesFilter === "pending" && Number(invoice.balanceAmount || 0) <= 0.01) return false;

    const invoiceDateKey = getInvoiceDateKey(invoice.invoiceDate || invoice.createdAt);
    if (dateRange === "month" && !invoiceDateKey.startsWith(currentMonth)) return false;
    if (dateRange === "custom") {
      if (!customStartDate || !customEndDate || customRangeInvalid) return false;
      if (!invoiceDateKey || invoiceDateKey < customStartDate || invoiceDateKey > customEndDate) return false;
    }
    return true;
  }), [invoices, salesFilter, dateRange, currentMonth, customStartDate, customEndDate, customRangeInvalid]);

  async function loadData() {
    try {
      const token = localStorage.getItem("token");
      const headers = { Authorization: `Bearer ${token}` };
      const [customersResponse, productsResponse, invoicesResponse] = await Promise.all([fetch(`${API_URL}/customers`, { headers }), fetch(`${API_URL}/products`, { headers }), fetch(`${API_URL}/invoices`, { headers })]);
      const customersData = await customersResponse.json();
      const productsData = await productsResponse.json();
      const invoicesData = await invoicesResponse.json();
      setError("");
      if (!customersResponse.ok) throw new Error(customersData.message || "Failed to load customers");
      if (!productsResponse.ok) throw new Error(productsData.message || "Failed to load products");
      if (!invoicesResponse.ok) throw new Error(invoicesData.message || "Failed to load sales history");
      setInvoices(invoicesData.invoices || []);
      setCustomers((customersData.customers || customersData.data || []).map(normalizeCustomer));
      setProducts(productsData.products || productsData.data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load data");
    } finally {
      setLoading(false);
    }
  }

  function selectCustomer(customerId: string) {
    const customer = customers.find((item) => item._id === customerId);
    setCustomerQuery(customer?.name || "");
    dispatch({ type: "set_customer", customerId, taxMode: "intra" });
  }

  function addProduct(product: InvoiceProduct) {
    setError("");
    setProductQuery("");
    dispatch({ type: "add_product", product });
    window.setTimeout(() => quantityRefs.current[product._id]?.focus(), 0);
  }

  async function createCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      setCreatingCustomer(true);
      setError("");
      const token = localStorage.getItem("token");
      const response = await fetch(`${API_URL}/customers`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(customerForm) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Failed to create customer");
      const created = normalizeCustomer(data.customer || data.data || data);
      setCustomers((previous) => [created, ...previous]);
      setCustomerForm(emptyCustomer);
      setCustomerDrawerOpen(false);
      setCustomerQuery(created.name);
      dispatch({ type: "set_customer", customerId: created._id, taxMode: "intra" });
      setMessage("Customer created successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create customer");
    } finally {
      setCreatingCustomer(false);
    }
  }

  async function createProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      setCreatingProduct(true);
      setError("");
      const token = localStorage.getItem("token");
      const response = await fetch(`${API_URL}/products`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ name: productForm.name, category: productForm.category, price: Number(productForm.price), stock: Number(productForm.stock) || 0, reorderLevel: Number(productForm.reorderLevel) || 10, gstRate: Number(productForm.gstRate) || 0, hsnCode: productForm.hsnCode }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Failed to create product");
      const created = data.product || data.data || data;
      setProducts((previous) => [created, ...previous]);
      setProductForm(emptyProduct);
      setProductDrawerOpen(false);
      addProduct(created);
      setMessage("Product created successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create product");
    } finally {
      setCreatingProduct(false);
    }
  }

  function validateInvoice() {
    if (!state.customerId && !state.walkInSelected) return "Please select a customer or choose Walk-in.";
    if (state.walkInSelected && !state.walkInCustomerName.trim()) return "Please enter a walk-in customer name.";
    if (state.items.length === 0) return "Please add at least one product.";
    if (state.items.some((item) => item.quantity <= 0)) return "Quantity must be greater than zero.";
    if (state.paidAmount < 0) return "Paid amount cannot be negative.";
    if (state.walkInSelected && Math.abs(calculation.paid - calculation.total) > 0.01) return "Walk-in sales must be paid in full. Credit and partial payments are not available.";
    if (state.walkInSelected && state.paymentMethod === "credit") return "Choose Cash, UPI or Card for a walk-in sale.";
    return "";
  }

  useEffect(() => {
    if (!state.walkInSelected) return;
    if (Math.abs(state.paidAmount - calculation.total) > 0.01) {
      dispatch({ type: "set_paid_amount", paidAmount: calculation.total });
    }
    if (state.paymentMethod === "credit") {
      dispatch({ type: "set_payment_method", paymentMethod: "cash" });
    }
  }, [state.walkInSelected, state.paidAmount, state.paymentMethod, calculation.total, dispatch]);

  function resetInvoiceForm() {
    dispatch({ type: "reset" });
    setCustomerQuery("");
    setProductQuery("");
    setHighlightedProduct(0);
    quantityRefs.current = {};
  }

  async function saveInvoice(mode: "print" | "new" | "save") {
    const validationError = validateInvoice();
    if (validationError) {
      setError(validationError);
      return;
    }
    let pdfWindow: Window | null = null;
    if (mode === "print") {
      pdfWindow = window.open("", "_blank");
    }

    try {
      setSaving(true);
      setError("");
      setMessage("");
      const token = localStorage.getItem("token");
      const paidAmount = calculation.paid;
      const paymentMethod = state.paymentMethod;
      const customerPayload = state.customerId
        ? { customerId: state.customerId }
        : {
            walkInCustomer: {
              name: state.walkInCustomerName.trim(),
              phone: state.walkInCustomerPhone.trim() || undefined,
            },
          };
      const response = await fetch(`${API_URL}/invoices`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ ...customerPayload, items: state.items.map((item) => ({ productId: item.productId, quantity: item.quantity, rate: item.rate })), paidAmount, paymentMethod: paidAmount > 0 ? paymentMethod : undefined, dueDate: state.dueDate || undefined, notes: state.notes, grandTotal: calculation.total }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Failed to save invoice");
      const savedInvoice = data.invoice as PdfInvoice | undefined;
      if (!savedInvoice) throw new Error("Invoice was saved, but the saved invoice data was not returned.");
      setSavedInvoiceId(data.invoice._id);
      const invoiceNumber = savedInvoice.invoiceNumber;
      dispatch({ type: "mark_saved", invoiceNumber });

      if (mode === "print") {
        try {
          const settings = await loadCompanySettings(token);
          openInvoicePdf(savedInvoice, settings, pdfWindow);
          pdfWindow = null;
          setMessage(`Invoice saved successfully${invoiceNumber ? `: ${invoiceNumber}` : ""}. PDF opened in a new tab.`);
          resetInvoiceForm();
        } catch (pdfError) {
          pdfWindow?.close();
          pdfWindow = null;
          setError(`Invoice saved successfully${invoiceNumber ? ` (${invoiceNumber})` : ""}, but PDF generation failed. ${getErrorMessage(pdfError, "Please try printing the saved invoice again.")}`);
        }
      } else {
        setMessage(`Invoice saved successfully${invoiceNumber ? `: ${invoiceNumber}` : "."}`);
      }

      await loadData();
      if (mode === "new" || mode === "save") {
        resetInvoiceForm();
      }
      if (mode === "save") {
        setSavedInvoiceId("");
        setShowInvoiceForm(false);
      }
    } catch (err) {
      pdfWindow?.close();
      setError(err instanceof Error ? err.message : "Failed to save invoice");
    } finally {
      setSaving(false);
    }
  }

  function cancelInvoice() {
    if (state.dirty && !window.confirm("Discard this unsaved invoice?")) return;
    resetInvoiceForm();
    setError("");
    setMessage("");
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "F2") {
        event.preventDefault();
        productInputRef.current?.focus();
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        saveInvoice("save");
      }
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        saveInvoice("print");
      }
      if (event.key === "Escape") {
        setCustomerDrawerOpen(false);
        setProductDrawerOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  if (loading) {
    return <main className="sales-page pos-sales-page"><div className="sales-loading">Loading sales data...</div></main>;
  }

  if (!showInvoiceForm) {
    return (
      <main className="sales-page pos-sales-page">
        <div className="pos-sales-shell">
          <header className="pos-sales-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
            <div>
              <div className="title-row"><h1>Sales History</h1></div>
              <p>View and track all invoices and sales transactions.</p>
            </div>
            <button type="button" className="ib-btn-primary" onClick={() => { setShowInvoiceForm(true); setError(""); setMessage(""); }}>+ Create Sale</button>
          </header>
          {error && <div className="error-message" role="alert">{error}</div>}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", flexWrap: "nowrap", gap: 10, margin: "0 0 12px", overflowX: "auto", whiteSpace: "nowrap" }}>
            <label htmlFor="sales-date-filter" style={{ fontSize: 14, color: "var(--muted-foreground, #64748b)" }}>Date</label>
            <select
              id="sales-date-filter"
              value={dateRange}
              onChange={(event) => setDateRange(event.target.value as "all" | "month" | "custom")}
              aria-label="Filter sales by date range"
              style={{ minWidth: 140, padding: "8px 10px", border: "1px solid var(--border, #e5e7eb)", borderRadius: 8, background: "var(--surface, #fff)", color: "inherit" }}
            >
              <option value="all">All time</option>
              <option value="month">This month</option>
              <option value="custom">Custom range</option>
            </select>
            {dateRange === "custom" && (
              <>
                <label htmlFor="sales-date-from" style={{ fontSize: 14, color: "var(--muted-foreground, #64748b)" }}>From</label>
                <input
                  id="sales-date-from"
                  type="date"
                  value={customStartDate}
                  max={customEndDate || undefined}
                  onChange={(event) => setCustomStartDate(event.target.value)}
                  aria-label="Sales start date"
                  style={{ padding: "7px 9px", border: "1px solid var(--border, #e5e7eb)", borderRadius: 8, background: "var(--surface, #fff)", color: "inherit" }}
                />
                <label htmlFor="sales-date-to" style={{ fontSize: 14, color: "var(--muted-foreground, #64748b)" }}>To</label>
                <input
                  id="sales-date-to"
                  type="date"
                  value={customEndDate}
                  min={customStartDate || undefined}
                  onChange={(event) => setCustomEndDate(event.target.value)}
                  aria-label="Sales end date"
                  style={{ padding: "7px 9px", border: "1px solid var(--border, #e5e7eb)", borderRadius: 8, background: "var(--surface, #fff)", color: "inherit" }}
                />
              </>
            )}
            <label htmlFor="sales-status-filter" style={{ fontSize: 14, color: "var(--muted-foreground, #64748b)" }}>Show</label>
            <select
              id="sales-status-filter"
              value={salesFilter}
              onChange={(event) => setSalesFilter(event.target.value as "all" | "pending")}
              aria-label="Filter sales by payment status"
              style={{ minWidth: 130, padding: "8px 10px", border: "1px solid var(--border, #e5e7eb)", borderRadius: 8, background: "var(--surface, #fff)", color: "inherit" }}
            >
              <option value="all">All sales</option>
              <option value="pending">Pending</option>
            </select>
          </div>
          {customRangeIncomplete && <p style={{ margin: "0 0 12px", color: "var(--muted-foreground, #64748b)", fontSize: 13 }}>Select both dates to apply the custom range.</p>}
          {customRangeInvalid && <p role="alert" style={{ margin: "0 0 12px", color: "var(--danger, #dc2626)", fontSize: 13 }}>The end date must be on or after the start date.</p>}
          <section className="invoice-card" style={{ overflowX: "auto" }}>
            {filteredInvoices.length === 0 ? <p>{invoices.length === 0 ? "No sales recorded yet. Create your first sale to get started." : customRangeIncomplete ? "Choose a start and end date to view sales." : customRangeInvalid ? "Choose a valid date range." : "No sales match the selected filters."}</p> : (
              <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                <thead><tr>
                  {["Invoice", "Customer", "Date", "Total", "Paid", "Balance", "Status", "Action"].map(label => <th key={label} style={{ padding: 12, borderBottom: "1px solid var(--border, #e5e7eb)", whiteSpace: "nowrap" }}>{label}</th>)}
                </tr></thead>
                <tbody>{filteredInvoices.map((invoice) => (
                  <tr key={invoice._id}>
                    <td style={{ padding: 12, borderBottom: "1px solid var(--border, #e5e7eb)" }}>{invoice.invoiceNumber || "—"}</td>
                    <td style={{ padding: 12, borderBottom: "1px solid var(--border, #e5e7eb)" }}>{invoice.customer?.name || invoice.walkInCustomer?.name || "Walk-in"}</td>
                    <td style={{ padding: 12, borderBottom: "1px solid var(--border, #e5e7eb)", whiteSpace: "nowrap" }}>{invoice.invoiceDate ? new Date(invoice.invoiceDate).toLocaleDateString() : invoice.createdAt ? new Date(invoice.createdAt).toLocaleDateString() : "—"}</td>
                    <td style={{ padding: 12, borderBottom: "1px solid var(--border, #e5e7eb)" }}>₹{Number(invoice.grandTotal || 0).toFixed(2)}</td>
                    <td style={{ padding: 12, borderBottom: "1px solid var(--border, #e5e7eb)" }}>₹{Number(invoice.paidAmount || 0).toFixed(2)}</td>
                    <td style={{ padding: 12, borderBottom: "1px solid var(--border, #e5e7eb)" }}>₹{Number(invoice.balanceAmount || 0).toFixed(2)}</td>
                    <td style={{ padding: 12, borderBottom: "1px solid var(--border, #e5e7eb)" }}>{invoice.paymentStatus || "—"}</td>
                    <td style={{ padding: 12, borderBottom: "1px solid var(--border, #e5e7eb)" }}><Link href={`/invoices/${invoice._id}`}>View</Link></td>
                  </tr>
                ))}</tbody>
              </table>
            )}
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="sales-page pos-sales-page">
      <div className="pos-sales-shell">
        <div className="sales-back-sticky-row">
          <button type="button" className="invoice-soft-btn sales-back-btn" onClick={() => { if (!state.dirty || window.confirm("Discard this unsaved sale?")) { resetInvoiceForm(); setShowInvoiceForm(false); setError(""); setMessage(""); } }}>← Back to sales</button>
        </div>
        <header className="pos-sales-header">
          <div>
            <div className="title-row"><h1>Create Sale</h1></div>
            <p>Build a GST-inclusive invoice quickly from customer, product and payment details.</p>
          </div>
          <div className="shortcut-hints" aria-label="Keyboard shortcuts">
            <span>F2 Find product</span>
            <span>Ctrl/Cmd + S Save</span>
          </div>
        </header>
        {message && <div className="success-message" role="status">{message}</div>}
        {savedInvoiceId && <Link href={`/invoices/${savedInvoiceId}`}>View saved invoice and WhatsApp delivery</Link>}
        {error && <div className="error-message" role="alert">{error}</div>}
        <div className="pos-invoice-flow">
          <CustomerCard customers={customers} selectedCustomer={selectedCustomer} customerId={state.customerId} walkInSelected={state.walkInSelected} customerQuery={customerQuery} walkInCustomerName={state.walkInCustomerName} walkInCustomerPhone={state.walkInCustomerPhone} invoiceNumber={state.invoiceNumber} invoiceDate={state.invoiceDate} dueDate={state.dueDate} onCustomerQueryChange={setCustomerQuery} onCustomerSelect={selectCustomer} onCustomerClear={() => { setCustomerQuery(""); dispatch({ type: "set_customer", customerId: "" }); }} onWalkInToggle={() => { setCustomerQuery(""); dispatch({ type: "set_walk_in_mode", selected: !state.walkInSelected }); }} onWalkInCustomerChange={(walkInCustomer) => dispatch({ type: "set_walk_in_customer", ...walkInCustomer })} onDueDateChange={(dueDate) => dispatch({ type: "set_due_date", dueDate })} onNewCustomer={() => setCustomerDrawerOpen(true)} />
          <section className="invoice-card items-card">
            <div className="invoice-card-heading"><div><h2>Items</h2><p>Enter products directly in the invoice table · Rates include GST</p></div><button type="button" className="invoice-soft-btn" onClick={() => setProductDrawerOpen(true)}>New product</button></div>
            <ItemsTable products={products} query={productQuery} highlightedIndex={highlightedProduct} inputRef={productInputRef} items={state.items} lines={calculation.lines} quantityRefs={quantityRefs} onQueryChange={setProductQuery} onHighlight={setHighlightedProduct} onAddProduct={addProduct} onQuantityChange={(productId, quantity) => dispatch({ type: "set_quantity", productId, quantity })} onRateChange={(productId, rate) => dispatch({ type: "set_rate", productId, rate })} onIncrement={(productId, step) => dispatch({ type: "increment_quantity", productId, step })} onRemove={(productId) => dispatch({ type: "remove_item", productId })} />
          </section>
          <SummaryPanel state={state} calculation={calculation} saving={saving} onPaymentMethodChange={(paymentMethod) => dispatch({ type: "set_payment_method", paymentMethod })} onPaidAmountChange={(paidAmount) => dispatch({ type: "set_paid_amount", paidAmount })} onTotalChange={(total) => dispatch({ type: "set_total", total })} onSave={saveInvoice} onCancel={cancelInvoice} />
        </div>
      </div>
      <NewCustomerDrawer open={customerDrawerOpen} form={customerForm} saving={creatingCustomer} onChange={setCustomerForm} onClose={() => setCustomerDrawerOpen(false)} onSubmit={createCustomer} />
      <NewProductDrawer open={productDrawerOpen} form={productForm} saving={creatingProduct} onChange={setProductForm} onClose={() => setProductDrawerOpen(false)} onSubmit={createProduct} />
    </main>
  );
}
