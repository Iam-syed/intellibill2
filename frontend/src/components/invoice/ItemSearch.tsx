import { KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Search } from "lucide-react";
import { InvoiceProduct } from "@/hooks/useInvoice";

type ItemSearchProps = {
  products: InvoiceProduct[];
  quickProducts: InvoiceProduct[];
  query: string;
  highlightedIndex: number;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onQueryChange: (query: string) => void;
  onHighlight: (index: number) => void;
  onAddProduct: (product: InvoiceProduct) => void;
  onNewProduct: () => void;
  placeholder?: string;
  categories?: string[];
  categoryFilter?: string;
  onCategoryChange?: (category: string) => void;
  showCategoryFilter?: boolean;
};

const money = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value || 0);

export default function ItemSearch({
  products,
  quickProducts,
  query,
  highlightedIndex,
  inputRef,
  onQueryChange,
  onHighlight,
  onAddProduct,
  onNewProduct,
  placeholder = "Search product, SKU or barcode",
  categories = [],
  categoryFilter = "",
  onCategoryChange,
  showCategoryFilter = false,
}: ItemSearchProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const filteredProducts = useMemo(() => products
    .filter((product) => {
      const haystack = `${product.name} ${product.sku || ""} ${product.hsnCode || ""} ${product.barcode || ""} ${product.category || ""}`.toLowerCase();
      const matchesQuery = !query.trim() || haystack.includes(query.trim().toLowerCase());
      const matchesCategory = !categoryFilter || product.category?.trim() === categoryFilter;
      return matchesQuery && matchesCategory;
    })
    .slice(0, 50), [products, query, categoryFilter]);

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, []);

  function selectProduct(product: InvoiceProduct) {
    onAddProduct(product);
    setIsOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setIsOpen(true);
      onHighlight(Math.min(highlightedIndex + 1, Math.max(filteredProducts.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setIsOpen(true);
      onHighlight(Math.max(highlightedIndex - 1, 0));
    } else if (event.key === "Enter" && isOpen) {
      event.preventDefault();
      const product = filteredProducts[highlightedIndex];
      if (product) selectProduct(product);
    } else if (event.key === "Escape") {
      setIsOpen(false);
    }
  }

  return (
    <div className="item-search-block" ref={rootRef}>
      <div className="item-search-topline">
        <label className="invoice-search-label">
          Product search
          <span className="invoice-search-shell">
            <Search size={17} aria-hidden="true" />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => {
                onQueryChange(event.target.value);
                onHighlight(0);
                setIsOpen(true);
              }}
              onFocus={() => setIsOpen(true)}
              onClick={() => setIsOpen(true)}
              onKeyDown={handleKeyDown}
              placeholder={placeholder}
              autoComplete="off"
              role="combobox"
              aria-expanded={isOpen}
              aria-autocomplete="list"
            />
          </span>
        </label>

        {showCategoryFilter && (
          <label className="item-search-category">
            <span>Category</span>
            <select
              value={categoryFilter}
              onChange={(event) => {
                onCategoryChange?.(event.target.value);
                setIsOpen(true);
                onHighlight(0);
              }}
              onFocus={() => setIsOpen(true)}
            >
              <option value="">All categories</option>
              {categories.map((category) => <option key={category} value={category}>{category}</option>)}
            </select>
          </label>
        )}

        <button type="button" className="invoice-soft-btn" onClick={onNewProduct}>
          <Plus size={16} aria-hidden="true" />
          New product
        </button>
      </div>

      {isOpen && (
        <div className="product-results" role="listbox" aria-label="Product search results">
          {filteredProducts.length > 0 ? filteredProducts.map((product, index) => (
            <button
              key={product._id}
              type="button"
              role="option"
              aria-selected={index === highlightedIndex}
              className="product-result"
              onMouseEnter={() => onHighlight(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => selectProduct(product)}
            >
              <span>
                <strong>{product.name}</strong>
                <small>
                  {[product.category, product.sku, product.hsnCode ? `HSN ${product.hsnCode}` : ""].filter(Boolean).join(" · ") || "Product"}
                </small>
              </span>
              <span className="ib-num">{money(product.price)}</span>
              <span>Stock {product.stock}</span>
            </button>
          )) : (
            <div className="product-results-empty" role="status">
              {query.trim() || categoryFilter ? "No matching products found" : "No products available"}
            </div>
          )}
        </div>
      )}

      {quickProducts.length > 0 && (
        <div className="quick-add-products" aria-label="Quick add products">
          <span>Quick add</span>
          <div>
            {quickProducts.map((product) => (
              <button key={product._id} type="button" className="quick-add-chip" onClick={() => selectProduct(product)}>
                {product.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
