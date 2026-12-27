"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BrainCircuit, Package, RefreshCw, TrendingUp } from "lucide-react";
import "./procurement.css";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api";

type Product = { _id: string; name: string };
type ForecastProduct = {
  productId: string;
  productName: string;
  status: "FORECAST_READY" | "INSUFFICIENT_DATA";
  forecast: number | null;
  selectedMethod: string | null;
  confidence: "VALIDATED" | "MEDIUM" | "INSUFFICIENT";
  observedSalesWeeks: number;
  demoHistory?: boolean;
  dataQuality?: { demoFixturesIncluded?: boolean };
  model: { name: string; trained: boolean; selected?: boolean; trainingSamples?: number; selectionReason?: string; reason?: string };
  accuracy: {
    ridgeRegression: { mae: number; wape: number | null; observations: number };
    selectedMethod: string;
  } | null;
  inventory: { currentStock: number | null; reorderLevel: number; incomingStockKnown: boolean };
  recommendation: { suggestedPurchaseQuantity: number; targetStock: number; explanation: string } | null;
};

type ForecastResponse = {
  products: ForecastProduct[];
  horizonDays: number;
  limitations: string[];
};

type ProductFilter = "forecasted" | "all";

function formatNumber(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(value);
}

function formatWape(value: number | null | undefined) {
  return value === null || value === undefined ? "—" : `${formatNumber(value)}%`;
}

export default function ProcurementPage() {
  const [horizon, setHorizon] = useState(30);
  const [productFilter, setProductFilter] = useState<ProductFilter>("forecasted");
  const [products, setProducts] = useState<ForecastProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [productCount, setProductCount] = useState(0);

  const loadForecast = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const token = localStorage.getItem("token");
      if (!token) throw new Error("Your session has expired. Please sign in again.");
      const productResponse = await fetch(`${API_URL}/procurement/products`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store"
      });
      const productData = await productResponse.json();
      if (!productResponse.ok) throw new Error(productData.message || "Could not load products.");
      const available: Product[] = Array.isArray(productData)
        ? productData
        : Array.isArray(productData.products) ? productData.products
        : Array.isArray(productData.data) ? productData.data : [];
      setProductCount(available.length);
      if (!available.length) {
        setProducts([]);
        return;
      }
      const ids = available.map(product => product._id).filter(Boolean);
      if (!ids.length) {
        setProducts([]);
        return;
      }

      // The backend intentionally caps each forecast request at 20 products.
      // Process the complete catalogue in sequential batches to respect that limit
      // without dropping products or increasing database concurrency.
      const allForecasts: ForecastProduct[] = [];
      for (let start = 0; start < ids.length; start += 20) {
        const batchIds = ids.slice(start, start + 20);
        const query = new URLSearchParams({ productIds: batchIds.join(","), horizon: String(horizon) });
        const response = await fetch(`${API_URL}/procurement/forecast?${query.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store"
        });
        const data = await response.json();
        if (!response.ok || !data.success) {
          throw new Error(data.message || `Unable to generate forecasts for product batch ${Math.floor(start / 20) + 1}.`);
        }
        const result = data as ForecastResponse;
        allForecasts.push(...(result.products || []));
      }

      setProducts(allForecasts);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load predictive procurement.");
    } finally {
      setLoading(false);
    }
  }, [horizon]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      void loadForecast();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [loadForecast]);

  const ready = products.filter(product => product.status === "FORECAST_READY");
  const displayedProducts = productFilter === "forecasted" ? ready : products;
  const regressionCount = ready.filter(product => product.selectedMethod === "RIDGE_REGRESSION").length;
  const wmaCount = ready.filter(product => product.selectedMethod === "WEIGHTED_MOVING_AVERAGE").length;
  const suggestedUnits = ready.reduce((sum, product) => sum + (product.recommendation?.suggestedPurchaseQuantity || 0), 0);
  const needsReview = ready.filter(product => (product.recommendation?.suggestedPurchaseQuantity || 0) > 0).length;

  return (
    <main className="procurement-page">
      <header className="procurement-header">
        <div>
          <div className="procurement-eyebrow"><BrainCircuit size={15} /> INVENTORY INTELLIGENCE</div>
          <h1>Predictive Procurement</h1>
          <p>Forecast product demand from your recorded sales and identify stock that may need replenishment.</p>
        </div>
        <div className="procurement-header-actions">
          <label className="procurement-horizon">
            <span>Forecast period</span>
            <select value={horizon} onChange={event => setHorizon(Number(event.target.value))}>
              <option value={7}>Next 7 days</option>
              <option value={15}>Next 15 days</option>
              <option value={30}>Next 30 days</option>
              <option value={60}>Next 60 days</option>
            </select>
          </label>
          <button type="button" className="procurement-refresh" onClick={() => void loadForecast()} disabled={loading}>
            <RefreshCw size={15} className={loading ? "procurement-spin" : ""} /> Refresh
          </button>
        </div>
      </header>

      {error && <div className="procurement-error"><AlertTriangle size={17} /> {error}</div>}

      <section className="procurement-kpis">
        <article className="procurement-kpi">
          <span><Package size={16} /> Products analysed</span>
          <strong>{loading ? "…" : productCount}</strong>
          <small>Products in the company catalogue</small>
        </article>
        <article className="procurement-kpi">
          <span><TrendingUp size={16} /> Forecasts ready</span>
          <strong>{loading ? "…" : ready.length}</strong>
          <small>Products with at least 8 usable consecutive weeks</small>
        </article>
        <article className="procurement-kpi">
          <span><BrainCircuit size={16} /> Forecast methods</span>
          <strong>{loading ? "…" : `${regressionCount} / ${wmaCount}`}</strong>
          <small>Ridge Regression / Weighted Moving Average</small>
        </article>
        <article className="procurement-kpi">
          <span><Package size={16} /> Suggested units</span>
          <strong>{loading ? "…" : formatNumber(suggestedUnits)}</strong>
          <small>{needsReview} products need replenishment review</small>
        </article>
      </section>

      <section className="procurement-panel">
        <div className="procurement-panel-heading">
          <div>
            <h2>Demand forecast and purchase recommendations</h2>
            <p>Products with 25+ usable consecutive weeks use Ridge Regression; products with 8–24 weeks use Weighted Moving Average. Fewer than 8 weeks is insufficient data.</p>
          </div>
          <div className="procurement-filter">
            <label htmlFor="procurement-product-filter">Show</label>
            <select
              id="procurement-product-filter"
              value={productFilter}
              onChange={event => setProductFilter(event.target.value as ProductFilter)}
            >
              <option value="forecasted">Forecasted products</option>
              <option value="all">All products</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="procurement-empty"><RefreshCw size={20} className="procurement-spin" /> Analysing historical sales…</div>
        ) : products.length === 0 ? (
          <div className="procurement-empty"><Package size={24} /> Add products and record sales invoices to begin forecasting.</div>
        ) : displayedProducts.length === 0 ? (
          <div className="procurement-empty"><Package size={24} /> No products have enough sales history for a forecast yet. Choose “All products” to view the full catalogue.</div>
        ) : (
          <div className="procurement-table-wrap">
            <table className="procurement-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Forecast demand</th>
                  <th>Current stock</th>
                  <th>Validation WAPE</th>
                  <th>Selected method</th>
                  <th>Suggested purchase</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {displayedProducts.map(product => (
                  <tr key={product.productId}>
                    <td><strong>{product.productName}</strong><small>{product.productId.slice(-6).toUpperCase()}</small></td>
                    <td>{product.forecast === null ? "—" : `${formatNumber(product.forecast)} units`}</td>
                    <td>{formatNumber(product.inventory.currentStock)}</td>
                    <td>{product.accuracy ? formatWape(product.accuracy.ridgeRegression.wape) : "Not validated"}</td>
                    <td>
                      {product.selectedMethod === "RIDGE_REGRESSION" ? (
                        <span className="procurement-method-regression">Ridge Regression</span>
                      ) : product.selectedMethod === "WEIGHTED_MOVING_AVERAGE" ? (
                        <span className="procurement-method-wma">Weighted Moving Average</span>
                      ) : "Not available"}
                      <small>{product.observedSalesWeeks} usable weeks{product.demoHistory ? " · demo history" : ""}</small>
                    </td>
                    <td><strong>{product.recommendation ? formatNumber(product.recommendation.suggestedPurchaseQuantity) : "—"}</strong></td>
                    <td><span className={product.status === "FORECAST_READY" ? "procurement-status-ready" : "procurement-status-warn"}>{product.status !== "FORECAST_READY" ? "Insufficient data" : product.confidence === "VALIDATED" ? "Validated" : "Estimate"}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!loading && products.length > 0 && (
          <div className="procurement-filter-summary">
            Showing {displayedProducts.length} of {products.length} products
            {productFilter === "forecasted" ? ` · ${products.length - ready.length} excluded due to insufficient data` : ""}
          </div>
        )}
      </section>

      <section className="procurement-notes">
        <div className="procurement-note-title"><AlertTriangle size={17} /> Forecasting limitations</div>
        <ul>
          <li>25+ consecutive usable weeks: Ridge Regression is validated on a chronological holdout and then refitted using all usable weeks.</li>
          <li>8–24 weeks: Weighted Moving Average estimate. Fewer than 8 usable weeks: insufficient data; no forecast or purchase recommendation is generated.</li>
          <li>Only the latest uninterrupted run of observed weeks is used. A gap resets the run, and a missing latest week blocks forecasting; missing sales are never treated as zero.</li>
          <li>Synthetic procurement demo observations are stored separately from invoices and do not change GST, sales, payment, inventory or ledger records.</li>
          <li>Stockout history, supplier lead times and incoming purchase orders are not yet tracked, so recommendations are estimates.</li>
          <li>Recommendations do not create purchase orders or modify inventory. Review quantities before placing an order.</li>
        </ul>
      </section>
    </main>
  );
}
