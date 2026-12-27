"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api";

type SearchResult = {
  id: string;
  type: "Invoice" | "Customer" | "Product" | "Supplier" | "Purchase";
  title: string;
  subtitle: string;
  href: string;
  haystack: string;
};

type SearchPayload = Record<string, unknown>;

async function loadCollection(path: string, key: string, token: string): Promise<Record<string, unknown>[]> {
  try {
    const response = await fetch(`${API_URL}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!response.ok) return [];
    const payload = await response.json() as SearchPayload;
    const records = payload[key];
    return Array.isArray(records) ? records as Record<string, unknown>[] : [];
  } catch {
    return [];
  }
}

function value(record: Record<string, unknown>, key: string): string {
  const result = record[key];
  return typeof result === "string" || typeof result === "number" ? String(result) : "";
}

function buildResults(collections: {
  invoices: Record<string, unknown>[];
  customers: Record<string, unknown>[];
  products: Record<string, unknown>[];
  suppliers: Record<string, unknown>[];
  purchases: Record<string, unknown>[];
}): SearchResult[] {
  const results: SearchResult[] = [];
  for (const item of collections.invoices) {
    const customer = item.customer && typeof item.customer === "object" ? item.customer as Record<string, unknown> : {};
    const title = value(item, "invoiceNumber") || "Invoice";
    const subtitle = String(customer.name || item.customerName || item.customerPhone || "Sales invoice");
    results.push({ id: value(item, "_id"), type: "Invoice", title, subtitle, href: `/invoices/${value(item, "_id")}`, haystack: [title, subtitle, value(item, "customerPhone"), value(item, "grandTotal")].join(" ") });
  }
  for (const item of collections.customers) {
    const title = value(item, "name");
    const subtitle = [value(item, "phone"), value(item, "email")].filter(Boolean).join(" · ");
    results.push({ id: value(item, "_id"), type: "Customer", title, subtitle, href: `/customers?search=${encodeURIComponent(title)}`, haystack: [title, subtitle, value(item, "gstNumber"), value(item, "address")].join(" ") });
  }
  for (const item of collections.products) {
    const title = value(item, "name");
    const subtitle = [value(item, "category"), value(item, "hsnCode") ? `HSN ${value(item, "hsnCode")}` : ""].filter(Boolean).join(" · ");
    results.push({ id: value(item, "_id"), type: "Product", title, subtitle, href: `/inventory?search=${encodeURIComponent(title)}`, haystack: [title, subtitle, value(item, "sku"), value(item, "barcode")].join(" ") });
  }
  for (const item of collections.suppliers) {
    const title = value(item, "name");
    const subtitle = [value(item, "phone"), value(item, "email")].filter(Boolean).join(" · ");
    results.push({ id: value(item, "_id"), type: "Supplier", title, subtitle, href: `/suppliers?search=${encodeURIComponent(title)}`, haystack: [title, subtitle, value(item, "gstNumber"), value(item, "address")].join(" ") });
  }
  for (const item of collections.purchases) {
    const supplier = item.supplier && typeof item.supplier === "object" ? item.supplier as Record<string, unknown> : {};
    const title = value(item, "billNumber") || "Purchase";
    const subtitle = String(supplier.name || item.supplierName || "Purchase bill");
    results.push({ id: value(item, "_id"), type: "Purchase", title, subtitle, href: `/purchases?search=${encodeURIComponent(title)}`, haystack: [title, subtitle, value(item, "grandTotal")].join(" ") });
  }
  return results.filter((item) => item.id && item.title);
}

export default function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [records, setRecords] = useState<SearchResult[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadMessage, setLoadMessage] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const close = () => {
    setOpen(false);
    setQuery("");
    setRecords(null);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      } else if (event.key === "Escape") {
        setOpen(false);
        setQuery("");
        setRecords(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    if (records) return;
    let cancelled = false;
    setLoading(true);
    setLoadMessage("");
    const token = localStorage.getItem("token") || "";
    Promise.all([
      loadCollection("/invoices", "invoices", token),
      loadCollection("/customers", "customers", token),
      loadCollection("/products", "products", token),
      loadCollection("/suppliers", "suppliers", token),
      loadCollection("/purchases", "purchases", token),
    ]).then(([invoices, customers, products, suppliers, purchases]) => {
      if (cancelled) return;
      const next = buildResults({ invoices, customers, products, suppliers, purchases });
      setRecords(next);
      if (!next.length) setLoadMessage("No searchable records were returned. Your account may not have access to these sections.");
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [open, records]);

  const matches = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    if (!term || !records) return [];
    return records.filter((item) => item.haystack.toLocaleLowerCase().includes(term)).slice(0, 12);
  }, [query, records]);

  const openResult = (result: SearchResult) => {
    window.dispatchEvent(new CustomEvent("intellibill:global-search", { detail: { query: result.title } }));
    close();
    router.push(result.href);
  };

  return (
    <>
      <button type="button" className="ib-search" onClick={() => setOpen(true)} aria-label="Search across IntelliBill">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4" />
        </svg>
        <span>Search invoices, customers, products…</span>
        <kbd>Ctrl K</kbd>
      </button>
      {open && (
        <div className="ib-search-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
          <section className="ib-search-dialog" role="dialog" aria-modal="true" aria-label="Global search">
            <div className="ib-search-input-wrap">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-4-4" />
              </svg>
              <input ref={inputRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search invoices, customers, products, suppliers…" aria-label="Search records" />
              <kbd>ESC</kbd>
            </div>
            <div className="ib-search-results">
              {!query.trim() && <p className="ib-search-hint">Type at least one word to search your business records.</p>}
              {loading && <p className="ib-search-hint">Loading searchable records…</p>}
              {query.trim() && !loading && matches.length === 0 && <p className="ib-search-hint">{records ? "No matching records found." : loadMessage || "Search is unavailable."}</p>}
              {matches.map((item) => (
                <button type="button" className="ib-search-result" key={`${item.type}-${item.id}`} onClick={() => openResult(item)}>
                  <span className="ib-search-result-icon">{item.type.slice(0, 1)}</span>
                  <span className="ib-search-result-copy"><strong>{item.title}</strong><small>{item.subtitle}</small></span>
                  <span className="ib-search-result-type">{item.type}</span>
                </button>
              ))}
              {query.trim() && matches.length > 0 && <p className="ib-search-footer">Showing up to 12 matches · Select a result to open its section</p>}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
