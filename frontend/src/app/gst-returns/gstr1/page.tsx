"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, FileText, RefreshCw } from "lucide-react";
import { jsPDF } from "jspdf";
import { getAuthToken } from "@/lib/auth";
import "./gstr1.css";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api";
const MONTHS = ["April", "May", "June", "July", "August", "September", "October", "November", "December", "January", "February", "March"];

type ReturnRow = {
  documentNumber: string; documentDate?: string | null; customerName: string; customerGSTIN: string;
  taxableValue: number; cgst: number; sgst: number; igst: number; totalTax: number; grandTotal: number;
  items: { productName: string; hsnCode: string; quantity: number; gstRate: number; taxableValue: number; cgst: number; sgst: number; igst: number; totalTax: number }[];
};
type Report = {
  filingFrequency: "monthly" | "quarterly"; period: { from: string; to: string }; generatedAt: string;
  counts: { b2bInvoices: number; unregisteredInvoices: number; creditNotes: number; invalidGSTINInvoices: number };
  b2b: ReturnRow[]; unregisteredSales: ReturnRow[]; gstinCorrections: ReturnRow[]; creditNotes: ReturnRow[];
  hsnSummary: { hsnCode: string; gstRate: number; quantity: number; taxableValue: number; cgst: number; sgst: number; igst: number; totalTax: number }[];
  totals: { taxableValue: number; cgst: number; sgst: number; igst: number; totalTax: number }; warnings: string[];
};
function money(value: number) {
  return "₹" + Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function rangeFor(frequency: "monthly" | "quarterly", year: number, period: number) {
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

export default function GSTR1Page() {
  const now = new Date();
  const [frequency, setFrequency] = useState<"monthly" | "quarterly">("monthly");
  const currentFYStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const currentFYMonth = (now.getMonth() + 9) % 12;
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
        const nextFrequency = data.settings?.filingFrequency === "quarterly" ? "quarterly" : "monthly";
        if (!cancelled) {
          setFrequency(nextFrequency);
          setPeriod(nextFrequency === "quarterly" ? Math.floor(currentFYMonth / 3) + 1 : currentFYMonth);
        }
      } catch (loadError) {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : "Could not load filing frequency.");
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
      const response = await fetch(`${API_URL}/gst-returns/gstr1?${query.toString()}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Could not prepare GSTR-1.");
      setReport(data);
    } catch (fetchError) {
      setReport(null); setError(fetchError instanceof Error ? fetchError.message : "Could not prepare GSTR-1.");
    } finally { setLoading(false); }
  }, [dateRange]);
  useEffect(() => {
    const timer = window.setTimeout(() => { setLoading(true); setError(""); void fetchReport(); }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchReport]);

  function downloadCSV() {
    if (!report) return;
    const lines: string[][] = [["Section", "Document Number", "Document Date", "Customer", "Customer GSTIN", "HSN", "GST Rate", "Quantity", "Taxable Value", "CGST", "SGST", "IGST", "Total GST", "Grand Total"]];
    const addRows = (section: string, rows: ReturnRow[]) => rows.forEach((row) => row.items.forEach((item) => lines.push([
      section, row.documentNumber, row.documentDate ? new Date(row.documentDate).toLocaleDateString("en-IN") : "",
      row.customerName, row.customerGSTIN, item.hsnCode, String(item.gstRate), String(item.quantity),
      String(item.taxableValue), String(item.cgst), String(item.sgst), String(item.igst), String(item.totalTax),
      String(item.taxableValue + item.totalTax),
    ])));
    addRows("B2B", report.b2b);
    addRows("Unregistered customer sales", report.unregisteredSales);
    addRows("GSTIN correction required", report.gstinCorrections);
    addRows("Sales return / credit note adjustment", report.creditNotes);
    report.hsnSummary.forEach((row) => lines.push(["HSN summary", "", "", "", "", row.hsnCode, String(row.gstRate), String(row.quantity), String(row.taxableValue), String(row.cgst), String(row.sgst), String(row.igst), String(row.totalTax), ""]));
    const blob = new Blob(["\uFEFF", lines.map((line) => line.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
    anchor.href = url; anchor.download = `GSTR-1-preparation-${dateRange.from}-to-${dateRange.to}.csv`; anchor.click(); URL.revokeObjectURL(url);
  }

  function downloadPDF() {
    if (!report) return;
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const left = 12;
    const right = pageWidth - 12;
    let y = 15;

    const addPageIfNeeded = (height = 8) => {
      if (y + height > pageHeight - 12) {
        doc.addPage();
        y = 15;
      }
    };
    const write = (value: string, x = left, size = 8, style: "normal" | "bold" = "normal") => {
      doc.setFont("helvetica", style);
      doc.setFontSize(size);
      doc.text(value, x, y);
    };
    const heading = (value: string) => {
      addPageIfNeeded(12);
      y += 4;
      write(value, left, 10, "bold");
      y += 6;
    };
    const moneyText = (value: number) => Number(value || 0).toFixed(2);

    write("GSTR-1 PREPARATION REPORT", left, 16, "bold");
    y += 7;
    write(`Period: ${dateRange.from} to ${dateRange.to}  |  Frequency: ${frequency === "monthly" ? "Monthly" : "Quarterly (QRMP)"}`, left, 9);
    y += 5;
    write(`Financial year: ${year}-${String(year + 1).slice(-2)}  |  Generated: ${new Date(report.generatedAt).toLocaleString("en-IN")}`, left, 8);
    y += 8;

    heading("Tax summary");
    const summary = [
      ["Net taxable value", moneyText(report.totals.taxableValue)],
      ["CGST", moneyText(report.totals.cgst)],
      ["SGST", moneyText(report.totals.sgst)],
      ["IGST", moneyText(report.totals.igst)],
      ["Net GST", moneyText(report.totals.totalTax)],
    ];
    const summaryWidth = (right - left) / summary.length;
    summary.forEach(([label, value], index) => {
      const x = left + index * summaryWidth;
      write(label, x, 7);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.text(value, x, y + 6);
    });
    y += 15;
    write(`Documents: B2B ${report.counts.b2bInvoices}  |  Unregistered sales ${report.counts.unregisteredInvoices}  |  Sales returns ${report.counts.creditNotes}  |  GSTIN corrections ${report.counts.invalidGSTINInvoices}`, left, 8);
    y += 7;

    const drawDocumentSection = (title: string, rows: ReturnRow[]) => {
      heading(title);
      const columns = [
        { label: "Document", x: 12 }, { label: "Date", x: 42 }, { label: "Customer", x: 62 },
        { label: "GSTIN", x: 101 }, { label: "Taxable", x: 139 }, { label: "CGST", x: 163 },
        { label: "SGST", x: 184 }, { label: "IGST", x: 205 }, { label: "GST", x: 226 },
        { label: "Total", x: 248 },
      ];
      addPageIfNeeded(12);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      columns.forEach((column) => doc.text(column.label, column.x, y));
      y += 2;
      doc.setDrawColor(170);
      doc.line(left, y, right, y);
      y += 5;
      if (!rows.length) {
        write("No documents for this period.", left, 7);
        y += 5;
        return;
      }
      rows.forEach((row) => {
        addPageIfNeeded(7);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(6.5);
        const values = [
          row.documentNumber.slice(0, 17),
          row.documentDate ? new Date(row.documentDate).toLocaleDateString("en-IN") : "-",
          row.customerName.slice(0, 22),
          row.customerGSTIN.slice(0, 18),
          moneyText(row.taxableValue),
          moneyText(row.cgst),
          moneyText(row.sgst),
          moneyText(row.igst),
          moneyText(row.totalTax),
          moneyText(row.grandTotal),
        ];
        values.forEach((value, index) => doc.text(value, columns[index].x, y));
        y += 5;
      });
      y += 2;
    };

    drawDocumentSection("B2B invoices", report.b2b);
    drawDocumentSection("Unregistered-customer sales", report.unregisteredSales);
    drawDocumentSection("Invoices needing GSTIN correction", report.gstinCorrections);
    drawDocumentSection("Sales returns / credit-note adjustments", report.creditNotes);

    heading("HSN-wise summary");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.text("HSN", 12, y);
    doc.text("GST rate", 48, y);
    doc.text("Quantity", 75, y);
    doc.text("Taxable value", 105, y);
    doc.text("CGST", 145, y);
    doc.text("SGST", 175, y);
    doc.text("IGST", 205, y);
    doc.text("Total GST", 235, y);
    y += 6;
    report.hsnSummary.forEach((row) => {
      addPageIfNeeded(7);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      [
        [row.hsnCode || "-", 12], [`${row.gstRate}%`, 48], [String(row.quantity), 75],
        [moneyText(row.taxableValue), 105], [moneyText(row.cgst), 145],
        [moneyText(row.sgst), 175], [moneyText(row.igst), 205], [moneyText(row.totalTax), 235],
      ].forEach(([value, x]) => doc.text(String(value), Number(x), y));
      y += 5;
    });
    if (!report.hsnSummary.length) {
      write("No HSN data for this period.", left, 7);
      y += 6;
    }

    heading("Warnings and filing checks");
    report.warnings.forEach((warning) => {
      const wrapped = doc.splitTextToSize(`• ${warning}`, right - left);
      addPageIfNeeded(wrapped.length * 4 + 2);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.text(wrapped, left, y);
      y += wrapped.length * 4 + 2;
    });
    addPageIfNeeded(12);
    y += 2;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text("Preparation report only — not an official GST portal upload file or confirmation of statutory compliance.", left, y);
    doc.save(`GSTR-1-preparation-${dateRange.from}-to-${dateRange.to}.pdf`);
  }

  return <main className="gstr1-page">
    <nav className="gst-return-switch" aria-label="GST return type"><Link href="/gst-returns/gstr1" aria-current="page" className="gst-return-tab active">GSTR-1</Link><Link href="/gst-returns/gstr3b" className="gst-return-tab">GSTR-3B</Link></nav>
    <header className="gstr1-header"><div><p className="gstr1-eyebrow">GST RETURNS</p><h1>GSTR-1 Preparation</h1><p>Review outward sales and sales-return adjustments for the selected filing period.</p></div>
      <div className="gstr1-header-actions"><Link href="/reports" className="gstr1-secondary-button">Back to Reports</Link><button className="gstr1-secondary-button" onClick={downloadPDF} disabled={!report || loading}><FileText size={16}/> Download PDF</button><button className="gstr1-primary-button" onClick={downloadCSV} disabled={!report || loading}><Download size={16}/> Download CSV</button></div>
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
        <div><span>B2B invoices</span><strong>{report.counts.b2bInvoices}</strong></div><div><span>Unregistered sales</span><strong>{report.counts.unregisteredInvoices}</strong></div><div><span>Sales returns</span><strong>{report.counts.creditNotes}</strong></div><div><span>GSTINs to correct</span><strong>{report.counts.invalidGSTINInvoices}</strong></div>
      </section>
      <section className="gstr1-summary"><div><span>Net taxable value</span><strong>{money(report.totals.taxableValue)}</strong></div><div><span>CGST</span><strong>{money(report.totals.cgst)}</strong></div><div><span>SGST</span><strong>{money(report.totals.sgst)}</strong></div><div><span>IGST</span><strong>{money(report.totals.igst)}</strong></div><div><span>Net GST</span><strong>{money(report.totals.totalTax)}</strong></div></section>
      <DataTable title="B2B invoices" subtitle="Invoices linked to customers with a valid GSTIN." rows={report.b2b} showGSTIN/>
      <DataTable title="Unregistered-customer sales" subtitle="Invoices without a saved customer GSTIN. This is not the statutory B2C-small/large classification." rows={report.unregisteredSales}/>
      <DataTable title="Invoices needing GSTIN correction" subtitle="Invalidly formatted GSTINs are kept separate and included in the totals until corrected." rows={report.gstinCorrections} showGSTIN/>
      <DataTable title="Sales returns / credit-note adjustments" subtitle="Returns recorded in IntelliBill during this period." rows={report.creditNotes}/>
      <section className="gstr1-card"><div className="gstr1-card-heading"><div><h2>HSN-wise summary</h2><p>Sales less recorded sales returns, grouped by HSN and GST rate.</p></div></div>
        <div className="gstr1-table-wrap"><table><thead><tr><th>HSN</th><th>GST rate</th><th>Qty</th><th>Taxable value</th><th>CGST</th><th>SGST</th><th>IGST</th><th>Total GST</th></tr></thead><tbody>
          {report.hsnSummary.map((row, index) => <tr key={`${row.hsnCode}-${row.gstRate}-${index}`}><td>{row.hsnCode}</td><td>{row.gstRate}%</td><td>{row.quantity}</td><td>{money(row.taxableValue)}</td><td>{money(row.cgst)}</td><td>{money(row.sgst)}</td><td>{money(row.igst)}</td><td>{money(row.totalTax)}</td></tr>)}
          {report.hsnSummary.length === 0 && <tr><td colSpan={8} className="gstr1-no-data">No line items in this period.</td></tr>}
        </tbody></table></div>
      </section>
      <section className="gstr1-warning-card"><h2>Before filing</h2><ul>{report.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul><p><FileText size={15}/> Generated {new Date(report.generatedAt).toLocaleString("en-IN")}. Downloads are preparation reports only, not official GST portal upload files.</p></section>
    </>}
  </main>;
}

function DataTable({ title, subtitle, rows, showGSTIN = false }: { title: string; subtitle: string; rows: ReturnRow[]; showGSTIN?: boolean }) {
  return <section className="gstr1-card"><div className="gstr1-card-heading"><div><h2>{title}</h2><p>{subtitle}</p></div><span>{rows.length} documents</span></div>
    <div className="gstr1-table-wrap"><table><thead><tr><th>Document</th><th>Date</th><th>Customer</th>{showGSTIN && <th>GSTIN</th>}<th>Taxable value</th><th>CGST</th><th>SGST</th><th>IGST</th><th>Total GST</th><th>Total</th></tr></thead><tbody>
      {rows.map((row, index) => <tr key={`${row.documentNumber}-${index}`}><td><strong>{row.documentNumber}</strong></td><td>{row.documentDate ? new Date(row.documentDate).toLocaleDateString("en-IN") : "—"}</td><td>{row.customerName}</td>{showGSTIN && <td>{row.customerGSTIN}</td>}<td>{money(row.taxableValue)}</td><td>{money(row.cgst)}</td><td>{money(row.sgst)}</td><td>{money(row.igst)}</td><td>{money(row.totalTax)}</td><td>{money(row.grandTotal)}</td></tr>)}
      {rows.length === 0 && <tr><td colSpan={showGSTIN ? 10 : 9} className="gstr1-no-data">No documents for this period.</td></tr>}
    </tbody></table></div>
  </section>;
}
