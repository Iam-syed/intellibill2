"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, FileText, RefreshCw } from "lucide-react";
import { jsPDF } from "jspdf";
import { getAuthToken } from "@/lib/auth";
import "../gstr1/gstr1.css";
import "./gstr3b.css";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api";
const MONTHS = ["April", "May", "June", "July", "August", "September", "October", "November", "December", "January", "February", "March"];

type Frequency = "monthly" | "quarterly";
type Report = {
  filingFrequency: Frequency;
  period: { from: string; to: string };
  generatedAt: string;
  counts: { salesInvoices: number; salesReturns: number; purchases: number; purchaseReturns: number };
  outwardSupplies: { invoiceCount: number; returnCount: number; taxableValue: number; igst: number; cgst: number; sgst: number; totalTax: number };
  inwardSupplies: { purchaseCount: number; returnCount: number; taxableValue: number; igst: number; cgst: number; sgst: number; recordedPurchaseTax: number; provisionalITC: boolean };
  taxPosition: { outputTax: number; provisionalRecordedITC: number; estimatedBalancePayable: number; excessRecordedITC: number; calculation: string };
  unavailableSections: string[];
  warnings: string[];
};

function money(value: number) {
  return "₹" + Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function rangeFor(frequency: Frequency, year: number, period: number) {
  const startFiscalMonth = frequency === "monthly" ? period : (period - 1) * 3;
  const endFiscalMonth = startFiscalMonth + (frequency === "monthly" ? 0 : 2);
  const startYear = year + (startFiscalMonth >= 9 ? 1 : 0);
  const endYear = year + (endFiscalMonth >= 9 ? 1 : 0);
  const startMonth = (startFiscalMonth + 3) % 12;
  const endMonth = (endFiscalMonth + 3) % 12;
  return {
    from: new Date(Date.UTC(startYear, startMonth, 1)).toISOString().slice(0, 10),
    to: new Date(Date.UTC(endYear, endMonth + 1, 0)).toISOString().slice(0, 10),
  };
}
function csvCell(value: unknown) {
  return '"' + String(value ?? "").replace(/"/g, '""') + '"';
}

export default function GSTR3BPage() {
  const now = new Date();
  const currentFYStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const currentFYMonth = (now.getMonth() + 9) % 12;
  const [frequency, setFrequency] = useState<Frequency>("monthly");
  const [year, setYear] = useState(currentFYStartYear);
  const [period, setPeriod] = useState(currentFYMonth);
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const years = useMemo(() => [currentFYStartYear - 2, currentFYStartYear - 1, currentFYStartYear, currentFYStartYear + 1], [currentFYStartYear]);
  const dateRange = useMemo(() => rangeFor(frequency, year, period), [frequency, year, period]);

  useEffect(() => {
    let cancelled = false;
    async function loadFrequency() {
      try {
        const token = getAuthToken();
        const response = await fetch(`${API_URL}/settings`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error(data.message || "Could not load company settings.");
        const next: Frequency = data.settings?.filingFrequency === "quarterly" ? "quarterly" : "monthly";
        if (!cancelled) {
          setFrequency(next);
          setPeriod(next === "quarterly" ? Math.floor(currentFYMonth / 3) + 1 : currentFYMonth);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load filing frequency.");
      }
    }
    void loadFrequency();
    return () => { cancelled = true; };
  }, [currentFYMonth]);

  const fetchReport = useCallback(async () => {
    try {
      const token = getAuthToken();
      if (!token) throw new Error("Your session has expired. Please sign in again.");
      const query = new URLSearchParams(dateRange);
      const response = await fetch(`${API_URL}/gst-returns/gstr3b?${query.toString()}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Could not prepare GSTR-3B.");
      setReport(data);
    } catch (e) {
      setReport(null); setError(e instanceof Error ? e.message : "Could not prepare GSTR-3B.");
    } finally { setLoading(false); }
  }, [dateRange]);

  useEffect(() => {
    const timer = window.setTimeout(() => { setLoading(true); setError(""); void fetchReport(); }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchReport]);

  function downloadCSV() {
    if (!report) return;
    const lines = [
      ["Section", "Particular", "Taxable value", "IGST", "CGST", "SGST", "Total GST"],
      ["3.1 - recorded outward supplies (unclassified)", "Sales net of recorded sales returns", report.outwardSupplies.taxableValue, report.outwardSupplies.igst, report.outwardSupplies.cgst, report.outwardSupplies.sgst, report.outwardSupplies.totalTax],
      ["4 - provisional ITC estimate", "Recorded purchases net of purchase returns", report.inwardSupplies.taxableValue, report.inwardSupplies.igst, report.inwardSupplies.cgst, report.inwardSupplies.sgst, report.inwardSupplies.recordedPurchaseTax],
      ["6.1 - aggregate estimate only", "Output GST less provisional recorded purchase GST", "", "", "", "", report.taxPosition.estimatedBalancePayable],
      ["Information", "Excess recorded purchase tax over output tax (not a confirmed refund/credit)", "", "", "", "", report.taxPosition.excessRecordedITC],
      ...report.unavailableSections.map((section) => ["Not captured", section, "", "", "", "", ""]),
      ...report.warnings.map((warning) => ["Warning", warning, "", "", "", "", ""]),
    ];
    const blob = new Blob(["\uFEFF", lines.map((line) => line.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = `GSTR-3B-preparation-${dateRange.from}-to-${dateRange.to}.csv`; anchor.click();
    URL.revokeObjectURL(url);
  }

  function downloadPDF() {
    if (!report) return;
    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const left = 14;
    const right = 196;
    let y = 17;
    const addPageIfNeeded = (height = 8) => {
      if (y + height > 282) { doc.addPage(); y = 17; }
    };
    const heading = (value: string) => {
      addPageIfNeeded(12); y += 4;
      doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.text(value, left, y); y += 7;
    };
    const line = (label: string, value: string) => {
      addPageIfNeeded(8);
      doc.setFont("helvetica", "normal"); doc.setFontSize(9);
      doc.text(label, left, y); doc.text(value, right, y, { align: "right" }); y += 7;
    };
    doc.setFont("helvetica", "bold"); doc.setFontSize(16); doc.text("GSTR-3B PREPARATION REPORT", left, y); y += 9;
    doc.setFont("helvetica", "normal"); doc.setFontSize(9);
    doc.text(`Period: ${dateRange.from} to ${dateRange.to}`, left, y); y += 6;
    doc.text(`Frequency: ${frequency === "monthly" ? "Monthly" : "Quarterly (QRMP)"} | FY: ${year}-${String(year + 1).slice(-2)}`, left, y); y += 6;
    doc.text(`Generated: ${new Date(report.generatedAt).toLocaleString("en-IN")}`, left, y); y += 5;

    heading("Recorded outward supplies (unclassified)");
    line("Taxable value", Number(report.outwardSupplies.taxableValue).toFixed(2));
    line("IGST", Number(report.outwardSupplies.igst).toFixed(2));
    line("CGST", Number(report.outwardSupplies.cgst).toFixed(2));
    line("SGST", Number(report.outwardSupplies.sgst).toFixed(2));
    line("Total output GST", Number(report.outwardSupplies.totalTax).toFixed(2));
    line(`Source documents: ${report.counts.salesInvoices} sales / ${report.counts.salesReturns} returns`, "");

    heading("Recorded inward supplies / provisional ITC estimate");
    line("Taxable value", Number(report.inwardSupplies.taxableValue).toFixed(2));
    line("IGST", Number(report.inwardSupplies.igst).toFixed(2));
    line("CGST", Number(report.inwardSupplies.cgst).toFixed(2));
    line("SGST", Number(report.inwardSupplies.sgst).toFixed(2));
    line("Recorded purchase GST (provisional ITC)", Number(report.inwardSupplies.recordedPurchaseTax).toFixed(2));
    line(`Source documents: ${report.counts.purchases} purchases / ${report.counts.purchaseReturns} returns`, "");

    heading("Aggregate tax position (not statutory set-off)");
    line("Output GST", Number(report.taxPosition.outputTax).toFixed(2));
    line("Less: provisional recorded purchase GST", Number(report.taxPosition.provisionalRecordedITC).toFixed(2));
    line("Estimated balance payable", Number(report.taxPosition.estimatedBalancePayable).toFixed(2));
    line("Excess recorded purchase tax", Number(report.taxPosition.excessRecordedITC).toFixed(2));
    const wrappedCalculation = doc.splitTextToSize(report.taxPosition.calculation, right - left);
    addPageIfNeeded(wrappedCalculation.length * 4 + 3);
    doc.setFont("helvetica", "italic"); doc.setFontSize(8); doc.text(wrappedCalculation, left, y); y += wrappedCalculation.length * 4 + 4;

    heading("Sections not captured by current records");
    report.unavailableSections.forEach((item) => {
      const wrapped = doc.splitTextToSize(`- ${item}`, right - left);
      addPageIfNeeded(wrapped.length * 4 + 2);
      doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.text(wrapped, left, y); y += wrapped.length * 4 + 2;
    });
    heading("Warnings and checks");
    report.warnings.forEach((warning) => {
      const wrapped = doc.splitTextToSize(`- ${warning}`, right - left);
      addPageIfNeeded(wrapped.length * 4 + 2);
      doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.text(wrapped, left, y); y += wrapped.length * 4 + 2;
    });
    addPageIfNeeded(12); y += 3;
    doc.setFont("helvetica", "bold"); doc.setFontSize(8);
    doc.text("Preparation estimate only — not an official GST portal upload file or filing confirmation.", left, y);
    doc.save(`GSTR-3B-preparation-${dateRange.from}-to-${dateRange.to}.pdf`);
  }

  return <main className="gstr1-page gstr3b-page">
    <nav className="gst-return-switch" aria-label="GST return type"><Link href="/gst-returns/gstr1" className="gst-return-tab">GSTR-1</Link><Link href="/gst-returns/gstr3b" aria-current="page" className="gst-return-tab active">GSTR-3B</Link></nav>
    <header className="gstr1-header">
      <div><p className="gstr1-eyebrow">GST RETURNS</p><h1>GSTR-3B Preparation</h1><p>Review recorded output tax, provisional purchase ITC and an aggregate tax estimate.</p></div>
      <div className="gstr1-header-actions">
        
        <button className="gstr1-secondary-button" onClick={downloadPDF} disabled={!report || loading}><FileText size={16}/> Download PDF</button>
        <button className="gstr1-primary-button" onClick={downloadCSV} disabled={!report || loading}><Download size={16}/> Download CSV</button>
      </div>
    </header>
    <section className="gstr1-filter-card">
      <div className="gstr1-filter-title"><div><strong>Return period</strong><span>Frequency from Company Profile settings</span></div><span className="gstr1-frequency">{frequency === "monthly" ? "Monthly" : "Quarterly (QRMP)"}</span></div>
      <div className="gstr1-filter-controls">
        <label>Financial year<select value={year} onChange={(event) => setYear(Number(event.target.value))}>{years.map((value) => <option key={value} value={value}>{value}-{String(value + 1).slice(-2)}</option>)}</select></label>
        <label>{frequency === "monthly" ? "Month" : "Quarter"}<select value={period} onChange={(event) => setPeriod(Number(event.target.value))}>
          {frequency === "monthly" ? MONTHS.map((month, index) => <option key={month} value={index}>{month}</option>) : ["Quarter 1 (Apr–Jun)", "Quarter 2 (Jul–Sep)", "Quarter 3 (Oct–Dec)", "Quarter 4 (Jan–Mar)"].map((quarter, index) => <option key={quarter} value={index + 1}>{quarter}</option>)}
        </select></label>
        <div className="gstr1-period-display"><span>Selected dates</span><strong>{dateRange.from} — {dateRange.to}</strong></div>
        <button className="gstr1-secondary-button" onClick={() => { setLoading(true); setError(""); void fetchReport(); }} disabled={loading}><RefreshCw size={15}/> Refresh</button>
      </div>
    </section>
    {error && <div className="gstr1-error">{error}</div>}
    {loading ? <div className="gstr1-empty"><RefreshCw className="gstr1-spin"/> Preparing return data…</div> : report && <>
      <section className="gstr1-kpis">
        <div><span>Sales invoices</span><strong>{report.counts.salesInvoices}</strong></div>
        <div><span>Sales returns</span><strong>{report.counts.salesReturns}</strong></div>
        <div><span>Purchase bills</span><strong>{report.counts.purchases}</strong></div>
        <div><span>Purchase returns</span><strong>{report.counts.purchaseReturns}</strong></div>
      </section>
      <section className="gstr1-summary gstr3b-summary">
        <div><span>Output GST</span><strong>{money(report.taxPosition.outputTax)}</strong></div>
        <div><span>Provisional purchase ITC</span><strong>{money(report.taxPosition.provisionalRecordedITC)}</strong></div>
        <div><span>Estimated balance payable</span><strong>{money(report.taxPosition.estimatedBalancePayable)}</strong></div>
        <div><span>Excess recorded purchase tax</span><strong>{money(report.taxPosition.excessRecordedITC)}</strong></div>
      </section>
      <section className="gstr1-card">
        <div className="gstr1-card-heading"><div><h2>Recorded outward supplies</h2><p>Sales net of recorded sales returns. Statutory supply classifications are not available.</p></div></div>
        <div className="gstr1-table-wrap"><table><thead><tr><th>Taxable value</th><th>IGST</th><th>CGST</th><th>SGST</th><th>Total output GST</th></tr></thead><tbody><tr><td>{money(report.outwardSupplies.taxableValue)}</td><td>{money(report.outwardSupplies.igst)}</td><td>{money(report.outwardSupplies.cgst)}</td><td>{money(report.outwardSupplies.sgst)}</td><td><strong>{money(report.outwardSupplies.totalTax)}</strong></td></tr></tbody></table></div>
      </section>
      <section className="gstr1-card">
        <div className="gstr1-card-heading"><div><h2>Recorded inward supplies / provisional ITC estimate</h2><p>Purchases net of recorded purchase returns. All recorded purchase GST is provisionally included, not legally verified as eligible ITC.</p></div></div>
        <div className="gstr1-table-wrap"><table><thead><tr><th>Taxable value</th><th>IGST</th><th>CGST</th><th>SGST</th><th>Recorded purchase GST</th></tr></thead><tbody><tr><td>{money(report.inwardSupplies.taxableValue)}</td><td>{money(report.inwardSupplies.igst)}</td><td>{money(report.inwardSupplies.cgst)}</td><td>{money(report.inwardSupplies.sgst)}</td><td><strong>{money(report.inwardSupplies.recordedPurchaseTax)}</strong></td></tr></tbody></table></div>
      </section>
      <section className="gstr1-card">
        <div className="gstr1-card-heading"><div><h2>Aggregate tax position</h2><p>{report.taxPosition.calculation}</p></div></div>
        <div className="gstr3b-tax-position"><div><span>Output GST</span><strong>{money(report.taxPosition.outputTax)}</strong></div><div><span>Less: provisional recorded purchase GST</span><strong>{money(report.taxPosition.provisionalRecordedITC)}</strong></div><div><span>Estimated balance payable</span><strong>{money(report.taxPosition.estimatedBalancePayable)}</strong></div><div><span>Excess recorded purchase tax</span><strong>{money(report.taxPosition.excessRecordedITC)}</strong></div></div>
      </section>
      <section className="gstr1-card">
        <div className="gstr1-card-heading"><div><h2>Sections not yet captured</h2><p>These cannot be safely populated from the current IntelliBill records.</p></div></div>
        <ul className="gstr3b-unavailable">{report.unavailableSections.map((item) => <li key={item}>{item}</li>)}</ul>
      </section>
      <section className="gstr1-warning-card"><h2>Before filing</h2><ul>{report.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul><p><FileText size={15}/> Generated {new Date(report.generatedAt).toLocaleString("en-IN")}. PDF and CSV are preparation reports only, not official GSTN upload files.</p></section>
    </>}
  </main>;
}
