"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

const SEARCH_PAGES: Record<string, { placeholder: string; label: string }> = {
  "/customers": { placeholder: "Search customers...", label: "Search customers" },
  "/suppliers": { placeholder: "Search suppliers...", label: "Search suppliers" },
  "/inventory": { placeholder: "Search products...", label: "Search products" },
  "/purchases": { placeholder: "Search purchases by bill, supplier or status...", label: "Search purchases" },
};

export default function GlobalSearch() {
  const pathname = usePathname();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const config = SEARCH_PAGES[pathname];

  useEffect(() => {
    setQuery("");
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && config) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [config]);

  if (!config) return null;

  const handleChange = (value: string) => {
    setQuery(value);
    window.dispatchEvent(new CustomEvent("intellibill:global-search", {
      detail: { query: value },
    }));
  };

  return (
    <div className="ib-search">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </svg>
      <input
        ref={inputRef}
        className="ib-search-field"
        value={query}
        onChange={(event) => handleChange(event.target.value)}
        placeholder={config.placeholder}
        aria-label={config.label}
        autoComplete="off"
      />
      <kbd>Ctrl K</kbd>
    </div>
  );
}
