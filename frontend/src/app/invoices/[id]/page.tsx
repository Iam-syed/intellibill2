"use client";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { openInvoicePdf, PdfInvoice, PdfCompanySettings } from "@/lib/invoicePdf";
import styles from "../../whatsapp/whatsapp.module.css";
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api";
type Details = {
    invoice: PdfInvoice & {
        _id: string;
        status?: string;
        isWalkIn?: boolean;
        customer?: {
            name?: string;
            phone?: string;
            address?: string;
            gstNumber?: string;
            whatsappNumber?: string;
        } | null;
    };
    settings: PdfCompanySettings | null;
};
async function loadInvoiceDetails(id: string): Promise<Details> {
    const token = localStorage.getItem("token") || "";
    const result = await invoiceRequest<{ invoice: Details["invoice"] }>(`/${id}`);
    let settings: PdfCompanySettings | null = null;
    try {
        const response = await fetch(`${API_URL}/settings`, {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
        });
        const body = await response.json();
        if (response.ok) settings = body.settings || null;
    } catch {
        // Invoice details remain available even if company settings cannot be loaded.
    }
    return { invoice: result.invoice, settings };
}
async function invoiceRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
    const response = await fetch(`${API_URL}/invoices${path}`, { ...options, headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("token") || ""}`, ...options.headers }, cache: "no-store" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.message || "Payment request failed.");
    return body;
}
const money = (n?: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(n || 0);
function getWhatsAppShareUrl(invoice: Details["invoice"]) {
    const savedNumber = invoice.customer?.whatsappNumber || invoice.customer?.phone || "";
    let phone = savedNumber.replace(/\D/g, "");
    if (phone.length === 10) phone = `91${phone}`;
    else if (phone.length === 11 && phone.startsWith("0")) phone = `91${phone.slice(1)}`;
    if (phone.length < 11 || phone.length > 15) return "";

    const date = invoice.invoiceDate ? new Date(invoice.invoiceDate) : null;
    const formattedDate = date && !Number.isNaN(date.getTime())
        ? date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
        : "—";
    const formatAmount = (value?: number) => `₹${Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const message = [
        `Dear ${invoice.customer?.name || invoice.customerName || "Customer"},`,
        "",
        "This is a reminder regarding your pending invoice.",
        `Invoice: ${invoice.invoiceNumber || "—"}`,
        `Date: ${formattedDate}`,
        `Total Amount: ${formatAmount(invoice.grandTotal)}`,
        `Paid Amount: ${formatAmount(invoice.paidAmount)}`,
        `Outstanding Balance: ${formatAmount(invoice.balanceAmount)}`,
        "",
        "Kindly clear the outstanding amount at your convenience.",
        "Thank you.",
    ].join("\n");
    return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
export default function InvoiceDetailsPage() {
    const { id } = useParams<{
        id: string;
    }>();
    const [data, setData] = useState<Details | null>(null), [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false);
    const [paymentAmount, setPaymentAmount] = useState("");
    const [paymentMethod, setPaymentMethod] = useState("cash");
    const [paymentReference, setPaymentReference] = useState("");
    const refresh = useCallback(async () => { const updated = await loadInvoiceDetails(id); setData(updated); return updated; }, [id]);
    useEffect(() => { const c = new AbortController(); void loadInvoiceDetails(id).then(loaded => { if (c.signal.aborted) return; setData(loaded); setPaymentAmount((Number(loaded.invoice.balanceAmount) || 0).toFixed(2)); }).catch((e: unknown) => { if (!c.signal.aborted)
        setError(e instanceof Error ? e.message : "Could not load invoice."); }); return () => c.abort(); }, [id]);
    const balance = Math.max(Number(data?.invoice.balanceAmount) || 0, 0);
    const isWalkIn = !!data && (data.invoice.isWalkIn === true || !data.invoice.customer);
    async function recordPayment(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!data || busy) return;
        const amount = Number(paymentAmount);
        if (!Number.isFinite(amount) || amount <= 0) { setError("Enter a payment amount greater than zero."); return; }
        if (amount > balance + 0.001) { setError(`Payment cannot exceed the outstanding balance of ${money(balance)}.`); return; }
        if (isWalkIn && Math.abs(amount - balance) > 0.01) { setError("Walk-in invoices must be settled with one full-balance payment."); return; }
        setBusy(true); setError(""); setNotice("");
        try {
            const result = await invoiceRequest<{ message?: string; invoice: Details["invoice"] }>(`/${id}/payment`, { method: "POST", body: JSON.stringify({ amount, method: paymentMethod, reference: paymentReference.trim() }) });
            setData(current => current ? { ...current, invoice: { ...current.invoice, paidAmount: result.invoice.paidAmount, balanceAmount: result.invoice.balanceAmount, paymentStatus: result.invoice.paymentStatus, payments: result.invoice.payments } } : current);
            setPaymentAmount((Number(result.invoice.balanceAmount) || 0).toFixed(2));
            setPaymentReference("");
            setNotice(result.message || `Payment of ${money(amount)} recorded successfully.`);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Payment could not be recorded.");
            await refresh().catch(() => { });
        } finally { setBusy(false); }
    }
    if (!data)
        return <main className={styles.page}><div className={styles.stickyBack}><Link className={styles.backLink} href="/sales">← Back to sales</Link></div><h1>Invoice details</h1>{error ? <p role="alert">{error}</p> : <p>Loading saved invoice…</p>}</main>;
    return <main className={styles.page}>
  <div className={styles.stickyBack}><Link className={styles.backLink} href="/sales">← Back to sales</Link></div>
  <header className={styles.header}><div><div className={styles.eyebrow}>SAVED GST INVOICE</div><h1>{data.invoice.invoiceNumber}</h1><p>{data.invoice.customer?.name || data.invoice.customerName || "Walk-in customer"}</p></div></header>
  {error && <div className={styles.error} role="alert">{error}</div>}{notice && <div className={styles.notice} role="status">{notice}</div>}
  <section className={styles.card}><h2>Invoice details</h2><div className={styles.metrics}><div><span>Grand total</span><strong>{money(data.invoice.grandTotal)}</strong></div><div><span>Paid</span><strong>{money(data.invoice.paidAmount)}</strong></div><div><span>Balance</span><strong>{money(data.invoice.balanceAmount)}</strong></div><div><span>Payment status</span><strong>{data.invoice.paymentStatus}</strong></div></div>
   <div className={styles.tableWrap}><table><thead><tr><th>Item</th><th>HSN</th><th>Quantity</th><th>Rate</th><th>Amount</th></tr></thead><tbody>{data.invoice.items?.map((item, index) => <tr key={index}><td>{item.productName}</td><td>{item.hsnCode}</td><td>{item.quantity}</td><td>{money(item.rate)}</td><td>{money(item.amount)}</td></tr>)}</tbody></table></div>
   <button disabled={!data.settings || busy} onClick={() => { try {
        if (data.settings)
            openInvoicePdf(data.invoice, data.settings);
    }
    catch (e) {
        setError(e instanceof Error ? e.message : "Could not open the invoice for printing.");
    } }}>Print Invoice</button>
   {balance > 0.009 && data.invoice.paymentStatus !== "PAID" && data.invoice.status !== "CANCELLED" && (
    getWhatsAppShareUrl(data.invoice) ? (
     <a className="reports-whatsapp-btn" href={getWhatsAppShareUrl(data.invoice)} target="_blank" rel="noopener noreferrer">
      Share on WhatsApp
     </a>
    ) : (
     <p className={styles.muted}>No valid WhatsApp number saved for this customer.</p>
    )
   )}
  </section>

  <section className={styles.card}>
   <div className={styles.sectionTitle}><h2>Payments</h2><span className={styles.badge}>{data.invoice.paymentStatus || "PENDING"}</span></div>
   <div className={styles.metrics}>
    <div><span>Invoice total</span><strong>{money(data.invoice.grandTotal)}</strong></div>
    <div><span>Amount received</span><strong>{money(data.invoice.paidAmount)}</strong></div>
    <div><span>Outstanding</span><strong>{money(balance)}</strong></div>
   </div>
   {data.invoice.status === "CANCELLED" || balance <= 0.009 ? <p className={styles.paymentSettled}>{data.invoice.status === "CANCELLED" ? "This invoice is cancelled. Payments cannot be recorded." : "This invoice is fully paid."}</p> : <form className={styles.paymentForm} onSubmit={recordPayment}>
    <h3>Record a payment</h3>
    {isWalkIn && <p className={styles.muted}>Walk-in invoice: the full outstanding balance must be received in one payment. Partial payments and credit are unavailable.</p>}
    <div className={styles.paymentFields}>
     <label>Amount received<input type="number" min="0.01" max={balance.toFixed(2)} step="0.01" required value={paymentAmount} readOnly={isWalkIn} onChange={e => setPaymentAmount(e.target.value)}/></label>
     <label>Payment method<select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank">Bank transfer</option><option value="card">Card</option></select></label>
     <label>Reference / transaction ID <span className={styles.optional}>(optional)</span><input type="text" maxLength={120} value={paymentReference} onChange={e => setPaymentReference(e.target.value)} placeholder="UPI reference, cheque no., etc."/></label>
    </div>
    <div className={styles.formFooter}><span className={styles.muted}>Balance after this payment: {money(Math.max(balance - (Number(paymentAmount) || 0), 0))}</span><button type="submit" disabled={busy || !paymentAmount || Number(paymentAmount) <= 0}>{busy ? "Recording…" : "Record payment"}</button></div>
   </form> }
   <h3 className={styles.paymentHistoryTitle}>Payment history</h3>
   {!data.invoice.payments?.length ? <p className={styles.muted}>No individual payment entries recorded for this invoice. Any customer advance used is reflected in the paid amount.</p> : <div className={styles.tableWrap}><table><thead><tr><th>Date</th><th>Method</th><th>Reference</th><th>Amount</th></tr></thead><tbody>{data.invoice.payments.map((payment, index) => <tr key={index}><td>{payment.paidAt ? new Date(payment.paidAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "—"}</td><td>{payment.method}</td><td>{payment.reference || "—"}</td><td>{money(payment.amount)}</td></tr>)}</tbody></table></div>}
  </section>
 </main>;
}
