"use client";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { openInvoicePdf, PdfInvoice, PdfCompanySettings } from "@/lib/invoicePdf";
import styles from "../../whatsapp/whatsapp.module.css";
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api";
type Delivery = {
    _id: string;
    status: string;
    outcome: string;
    mode: string;
    source: string;
    createdAt: string;
    filename?: string;
    pdfSha256?: string;
    messageId?: string;
    error?: {
        code: string;
        message: string;
    };
};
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
    consent?: {
        optedIn: boolean;
        optedOutAt?: string;
        numberMatches: boolean;
        consentSource?: string;
    };
    mode: string;
    sendingEnabled: boolean;
    assignedToAccount: boolean;
    ineligibleReason?: string;
    deliveries: Delivery[];
};
async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const response = await fetch(`${API_URL}/whatsapp-invoice-delivery${path}`, { ...options, headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("token") || ""}`, ...options.headers }, cache: "no-store" });
    const body = await response.json();
    if (!response.ok)
        throw new Error(body.message || "Invoice delivery request failed.");
    return body;
}
async function invoiceRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
    const response = await fetch(`${API_URL}/invoices${path}`, { ...options, headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("token") || ""}`, ...options.headers }, cache: "no-store" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.message || "Payment request failed.");
    return body;
}
const money = (n?: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(n || 0);
export default function InvoiceDetailsPage() {
    const { id } = useParams<{
        id: string;
    }>();
    const [data, setData] = useState<Details | null>(null), [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false);
    const [consentSource, setConsentSource] = useState(""), [confirmed, setConfirmed] = useState(false);
    const [paymentAmount, setPaymentAmount] = useState("");
    const [paymentMethod, setPaymentMethod] = useState("cash");
    const [paymentReference, setPaymentReference] = useState("");
    const refresh = useCallback(async () => { const updated = await request<Details>(`/invoices/${id}`); setData(updated); return updated; }, [id]);
    useEffect(() => { const c = new AbortController(); void request<Details>(`/invoices/${id}`, { signal: c.signal }).then(loaded => { setData(loaded); setPaymentAmount((Number(loaded.invoice.balanceAmount) || 0).toFixed(2)); }).catch((e: unknown) => { if (!c.signal.aborted)
        setError(e instanceof Error ? e.message : "Could not load invoice."); }); return () => c.abort(); }, [id]);
    const pending = !!data?.deliveries.some(d => d.outcome === "pending");
    const balance = Math.max(Number(data?.invoice.balanceAmount) || 0, 0);
    const isWalkIn = !!data && (data.invoice.isWalkIn === true || !data.invoice.customer);
    useEffect(() => { if (!pending)
        return; let loading = false; const c = new AbortController(); const timer = setInterval(() => { if (loading)
        return; loading = true; void request<Details>(`/invoices/${id}`, { signal: c.signal }).then(setData).catch(() => { }).finally(() => { loading = false; }); }, 5000); return () => { clearInterval(timer); c.abort(); }; }, [id, pending]);
    async function action(work: () => Promise<void>) { if (busy)
        return; setBusy(true); setError(""); setNotice(""); try {
        await work();
        await refresh();
    }
    catch (e) {
        setError(e instanceof Error ? e.message : "Request failed.");
        await refresh().catch(() => { });
    }
    finally {
        setBusy(false);
    } }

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
    async function download(delivery: Delivery) { await action(async () => { const response = await fetch(`${API_URL}/whatsapp-invoice-delivery/invoices/${id}/deliveries/${delivery._id}/pdf`, { headers: { Authorization: `Bearer ${localStorage.getItem("token") || ""}` } }); if (!response.ok)
        throw new Error("PDF is not available for this delivery attempt."); const url = URL.createObjectURL(await response.blob()); const a = document.createElement("a"); a.href = url; a.download = delivery.filename || "Invoice.pdf"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000); }); }
    if (!data)
        return <main className={styles.page}><h1>Invoice details</h1>{error ? <p role="alert">{error}</p> : <p>Loading saved invoice…</p>}<Link href="/sales">Back to sales</Link></main>;
    const optedIn = data.consent?.optedIn && data.consent.numberMatches && !data.consent.optedOutAt;
    const duplicate = data.mode !== "dry-run" && data.deliveries.some(d => d.mode === data.mode && d.outcome !== "skipped");
    return <main className={styles.page}>
  <header className={styles.header}><div><div className={styles.eyebrow}>SAVED GST INVOICE</div><h1>{data.invoice.invoiceNumber}</h1><p>{data.invoice.customer?.name || data.invoice.customerName || "Walk-in customer"}</p></div><Link href="/sales">Back to sales</Link></header>
  {error && <div className={styles.error} role="alert">{error}</div>}{notice && <div className={styles.notice} role="status">{notice}</div>}
  <section className={styles.card}><h2>Invoice details</h2><div className={styles.metrics}><div><span>Grand total</span><strong>{money(data.invoice.grandTotal)}</strong></div><div><span>Paid</span><strong>{money(data.invoice.paidAmount)}</strong></div><div><span>Balance</span><strong>{money(data.invoice.balanceAmount)}</strong></div><div><span>Payment status</span><strong>{data.invoice.paymentStatus}</strong></div></div>
   <div className={styles.tableWrap}><table><thead><tr><th>Item</th><th>HSN</th><th>Quantity</th><th>Rate</th><th>Amount</th></tr></thead><tbody>{data.invoice.items?.map((item, index) => <tr key={index}><td>{item.productName}</td><td>{item.hsnCode}</td><td>{item.quantity}</td><td>{money(item.rate)}</td><td>{money(item.amount)}</td></tr>)}</tbody></table></div>
   <button disabled={!data.settings || busy} onClick={() => { try {
        if (data.settings)
            openInvoicePdf(data.invoice, data.settings);
    }
    catch (e) {
        setError(e instanceof Error ? e.message : "PDF failed.");
    } }}>Open GST invoice PDF</button>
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
  <section className={styles.card}><div className={styles.sectionTitle}><h2>WhatsApp Invoice Delivery</h2><span className={styles.badge}>{data.mode}</span></div>
   <p>This is separate from payment reminders. Invoice PDFs can be delivered even when paid in full. Dry runs generate the actual PDF locally and never upload or send it to Meta.</p>
   <p>Customer WhatsApp: <strong>{data.invoice.customer?.whatsappNumber || "Not set — update the linked customer"}</strong></p>
   {optedIn ? <><p>Invoice-delivery consent recorded: {data.consent?.consentSource}</p><button className={styles.subtle} disabled={busy} onClick={() => void action(async () => { await request(`/invoices/${id}/consent`, { method: "PUT", body: JSON.stringify({ optedIn: false }) }); setNotice("Invoice PDF delivery opted out."); })}>Record invoice-delivery opt-out</button></> : <div className={styles.consent}>
    <label className={styles.checkbox}><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/> Customer explicitly agreed to receive invoice PDFs on WhatsApp</label>
    <input aria-label="Invoice delivery consent source and date" maxLength={300} placeholder="Consent source and date" value={consentSource} onChange={e => setConsentSource(e.target.value)}/>
    <button disabled={busy || !confirmed || !consentSource.trim() || !data.invoice.customer?.whatsappNumber} onClick={() => void action(async () => { await request(`/invoices/${id}/consent`, { method: "PUT", body: JSON.stringify({ optedIn: true, consentSource }) }); setConfirmed(false); setConsentSource(""); setNotice("Invoice PDF consent recorded. Future eligible invoices queue automatically; use Send via WhatsApp for this saved invoice."); })}>Record invoice PDF consent</button>
   </div>}
   {(data.mode !== "dry-run" || data.ineligibleReason === "INVOICE_CANCELLED") && data.ineligibleReason && <p className={styles.reason}>{data.ineligibleReason.replaceAll("_", " ").toLowerCase()}</p>}
   {duplicate && <p className={styles.muted}>A delivery is already reserved for this invoice in this mode. Repeat sends are blocked, including after a timeout or failure.</p>}
   <div className={styles.formFooter}><button disabled={busy || (data.mode === "dry-run" ? data.ineligibleReason === "INVOICE_CANCELLED" : (!!data.ineligibleReason || duplicate || !data.sendingEnabled || !data.assignedToAccount))} onClick={() => {
            if (data.mode !== "dry-run" && !window.confirm(`Send the actual invoice PDF to ${data.invoice.customer?.whatsappNumber} via WhatsApp?`))
                return;
            void action(async () => { const result = await request<{
                message: string;
            }>(`/invoices/${id}/send`, { method: "POST", body: "{}" }); setNotice(result.message); });
        }}>{busy ? "Processing…" : data.mode === "dry-run" ? "Generate PDF (dry run)" : "Send via WhatsApp"}</button><button disabled={busy} onClick={() => void action(async () => { setNotice("Delivery status refreshed."); })}>Refresh delivery status</button></div>
  </section>
  <section className={styles.card}><h2>Invoice delivery history</h2><p className={styles.muted}>Accepted is not delivered. Sent/delivered/read/failed updates require signed Meta webhooks. Pending work refreshes automatically.</p>
   {!data.deliveries.length ? <p>No invoice delivery attempts.</p> : <div className={styles.tableWrap}><table><thead><tr><th>Attempt</th><th>Outcome / status</th><th>Document</th><th>Details</th></tr></thead><tbody>{data.deliveries.map(d => <tr key={d._id}><td>{d.source} · {d.mode}<span>{new Date(d.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</span></td><td>{d.outcome === "simulated" ? "Dry run — not sent" : `${d.outcome} / ${d.status}`}</td><td>{d.pdfSha256 ? <button className={styles.subtle} disabled={busy} onClick={() => void download(d)}>Download generated PDF</button> : "Not generated"}</td><td>{d.error && <small className={styles.reason}>{d.error.code}: {d.error.message}</small>}{d.messageId && <small>{d.messageId}</small>}</td></tr>)}</tbody></table></div>}
  </section>
 </main>;
}
