"use client";

import { ActionMenu } from "@/components/action-menu";
import { FormEvent, useEffect, useMemo, useState } from "react";

type Customer = {
  _id: string;
  name: string;
  phone: string;
  whatsappNumber?: string;
  email?: string;
  address?: string;
  gstNumber?: string;
  whatsappRemindersOptIn?: boolean;
  isActive?: boolean;
  createdAt?: string;
};

type CustomerSummary = {
  customer: Customer;
  totalInvoices: number;
  totalSales: number;
  totalPaid: number;
  totalOutstanding: number;
};

type CustomerForm = {
  name: string;
  phone: string;
  whatsappNumber: string;
  email: string;
  gstNumber: string;
  address: string;
  whatsappRemindersOptIn: boolean;
};

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api";

const emptyForm: CustomerForm = {
  name: "",
  phone: "",
  whatsappNumber: "",
  email: "",
  gstNumber: "",
  address: "",
  whatsappRemindersOptIn: false,
};

function getToken() {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("token") || "";
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);
}

function formatDate(value?: string) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState("");

  useEffect(() => {
    const initialSearch = new URLSearchParams(window.location.search).get("search");
    const initialSearchTimer = initialSearch
      ? window.setTimeout(() => setSearch(initialSearch), 0)
      : undefined;

    const handleGlobalSearch = (event: Event) => {
      const query = (event as CustomEvent<{ query?: string }>).detail?.query;
      setSearch(query || "");
    };
    window.addEventListener("intellibill:global-search", handleGlobalSearch);
    return () => {
      if (initialSearchTimer !== undefined) window.clearTimeout(initialSearchTimer);
      window.removeEventListener("intellibill:global-search", handleGlobalSearch);
    };
  }, []);

  const [showForm, setShowForm] = useState(false);
  const [editingCustomer, setEditingCustomer] =
    useState<Customer | null>(null);

  const [form, setForm] = useState<CustomerForm>(emptyForm);
  const [invalidFields, setInvalidFields] = useState<Record<string, boolean>>({});

  const [selectedCustomer, setSelectedCustomer] =
    useState<Customer | null>(null);

  const [summary, setSummary] = useState<CustomerSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  async function loadCustomers() {
    try {

      const response = await fetch(`${API_URL}/customers`, {
        headers: {
          Authorization: `Bearer ${getToken()}`,
        },
      });

      const data = await response.json();
      setError("");

      if (!response.ok) {
        throw new Error(data.message || "Failed to load customers");
      }

      setCustomers(data.customers || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load customers"
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void loadCustomers(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const filteredCustomers = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return customers;

    return customers.filter((customer) =>
      [
        customer.name,
        customer.phone,
        customer.email,
        customer.gstNumber,
        customer.address,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query))
    );
  }, [customers, search]);

  const customersWithGST = useMemo(
    () =>
      customers.filter(
        (customer) => customer.gstNumber?.trim()
      ).length,
    [customers]
  );

  const [outstandingMap, setOutstandingMap] = useState<
    Record<string, number>
  >({});

  useEffect(() => {
    async function loadOutstanding() {
      if (!customers.length) {
        setOutstandingMap({});
        return;
      }

      const entries = await Promise.all(
        customers.map(async (customer) => {
          try {
            const response = await fetch(
              `${API_URL}/customers/${customer._id}/summary`,
              {
                headers: {
                  Authorization: `Bearer ${getToken()}`,
                },
              }
            );

            const data = await response.json();

            if (!response.ok) {
              return [customer._id, 0] as const;
            }

            return [
              customer._id,
              Number(data.summary?.totalOutstanding || 0),
            ] as const;
          } catch {
            return [customer._id, 0] as const;
          }
        })
      );

      setOutstandingMap(Object.fromEntries(entries));
    }

    loadOutstanding();
  }, [customers]);

  const totalOutstanding = useMemo(
    () =>
      Object.values(outstandingMap).reduce(
        (total, value) => total + Number(value || 0),
        0
      ),
    [outstandingMap]
  );

  function openAddForm() {
    setEditingCustomer(null);
    setForm(emptyForm);
    setInvalidFields({});
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function openEditForm(customer: Customer) {
    setEditingCustomer(customer);
    setInvalidFields({});

    setForm({
      name: customer.name || "",
      phone: customer.phone || "",
      whatsappNumber: customer.whatsappNumber || "",
      email: customer.email || "",
      gstNumber: customer.gstNumber || "",
      address: customer.address || "",
      whatsappRemindersOptIn: customer.whatsappRemindersOptIn === true,
    });

    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function closeForm() {
    if (saving) return;

    setShowForm(false);
    setEditingCustomer(null);
    setForm(emptyForm);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const requiredFields = [
      { key: "name", value: form.name, message: "Customer name is required." },
      { key: "phone", value: form.phone, message: "Phone number is required." },
    ] as const;
    const missingFields = requiredFields.filter((field) => !field.value.trim());

    if (missingFields.length) {
      setInvalidFields(Object.fromEntries(missingFields.map((field) => [field.key, true])));
      setError(missingFields[0].message);
      window.requestAnimationFrame(() => {
        const input = document.getElementById(`customer-${missingFields[0].key}`);
        input?.scrollIntoView({ behavior: "smooth", block: "center" });
        input?.focus();
      });
      return;
    }

    setInvalidFields({});
    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim(),
        whatsappNumber: form.whatsappNumber.trim(),
        email: form.email.trim(),
        gstNumber: form.gstNumber.trim(),
        address: form.address.trim(),
        whatsappRemindersOptIn: form.whatsappRemindersOptIn,
      };

      const url = editingCustomer
        ? `${API_URL}/customers/${editingCustomer._id}`
        : `${API_URL}/customers`;

      const method = editingCustomer ? "PUT" : "POST";

      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getToken()}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to save customer");
      }

      await loadCustomers();

      setShowForm(false);
      setEditingCustomer(null);
      setForm(emptyForm);

      setSuccess(
        editingCustomer
          ? "Customer updated successfully."
          : "Customer added successfully."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save customer"
      );
    } finally {
      setSaving(false);
    }
  }

  async function toggleCustomerStatus(customer: Customer) {
    const nextActive = customer.isActive === false;
    const action = nextActive ? "reactivate" : "deactivate";
    const confirmed = window.confirm(nextActive
      ? `Reactivate "${customer.name}"? It will become available for new sales.`
      : `Deactivate "${customer.name}"? Existing invoices, balances, and payment history will be preserved. WhatsApp reminders will be disabled.`);
    if (!confirmed) return;
    try {
      setError("");
      setSuccess("");
      const response = await fetch(`${API_URL}/customers/${customer._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || `Failed to ${action} customer`);
      if (selectedCustomer?._id === customer._id && !nextActive) {
        setSelectedCustomer(null);
        setSummary(null);
      }
      await loadCustomers();
      setSuccess(`Customer ${nextActive ? "reactivated" : "deactivated"} successfully.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} customer`);
    }
  }

  async function openCustomerDetails(customer: Customer) {
    try {
      setSelectedCustomer(customer);
      setSummary(null);
      setSummaryLoading(true);
      setError("");

      const response = await fetch(
        `${API_URL}/customers/${customer._id}/summary`,
        {
          headers: {
            Authorization: `Bearer ${getToken()}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to load customer summary");
      }

      setSummary(data.summary || null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load customer summary"
      );
    } finally {
      setSummaryLoading(false);
    }
  }

  return (
    <main className="customers-page">
      <section className="customers-header">
        <div>
          <div className="customers-breadcrumb">
            Dashboard <span>/</span> Customers
          </div>

          <h1>Customers</h1>

          <p>
            Manage your customer relationships and outstanding balances.
          </p>
        </div>

        <button className="customers-primary-btn" onClick={openAddForm}>
          <span>+</span>
          Add Customer
        </button>
      </section>

      {error && (
        <div className="customers-alert customers-alert-error">
          {error}
          <button onClick={() => setError("")}>×</button>
        </div>
      )}

      {success && (
        <div className="customers-alert customers-alert-success">
          {success}
          <button onClick={() => setSuccess("")}>×</button>
        </div>
      )}

      <section className="customers-stat-grid">
        <div className="customers-stat-card">
          <div className="customers-stat-icon">👥</div>

          <div>
            <span>Total Customers</span>
            <strong>{customers.length}</strong>
          </div>
        </div>

        <div className="customers-stat-card">
          <div className="customers-stat-icon">✓</div>

          <div>
            <span>Customers with GSTIN</span>
            <strong>{customersWithGST}</strong>
          </div>
        </div>

        <div className="customers-stat-card">
          <div className="customers-stat-icon">₹</div>

          <div>
            <span>Outstanding Amount</span>
            <strong>{formatCurrency(totalOutstanding)}</strong>
          </div>
        </div>
      </section>

      <section className="customers-card">
        <div className="customers-toolbar">
          <div>
            <h2>Customer Directory</h2>
            <p>
              {filteredCustomers.length} customer
              {filteredCustomers.length === 1 ? "" : "s"} found
            </p>
          </div>

        </div>

        <div className="customers-table-wrap">
          <table className="customers-table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Phone</th>
                <th>GSTIN</th>
                <th>Email</th>
                <th>Outstanding</th>
                <th>Status</th>
                <th>Added</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="customers-empty">
                    Loading customers...
                  </td>
                </tr>
              ) : filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="customers-empty">
                    <div className="customers-empty-icon">👥</div>

                    <strong>
                      {search
                        ? "No customers found"
                        : "No customers yet"}
                    </strong>

                    <p>
                      {search
                        ? "Try changing your search."
                        : "Add your first customer to get started."}
                    </p>

                    {!search && (
                      <button
                        className="customers-secondary-btn"
                        onClick={openAddForm}
                      >
                        + Add Customer
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((customer) => (
                  <tr key={customer._id}>
                    <td>
                      <button
                        className="customers-name-btn"
                        onClick={() => openCustomerDetails(customer)}
                      >
                        <span className="customers-avatar">
                          {customer.name.charAt(0).toUpperCase()}
                        </span>

                        <span>
                          <strong>{customer.name}</strong>
                          <small>{customer.address || "No address"}</small>
                        </span>
                      </button>
                    </td>

                    <td>{customer.phone || "—"}</td>

                    <td>
                      {customer.gstNumber ? (
                        <span className="customers-gstin">
                          {customer.gstNumber}
                        </span>
                      ) : (
                        <span className="customers-muted">—</span>
                      )}
                    </td>

                    <td>{customer.email || "—"}</td>

                    <td>
                      <strong
                        className={
                          Number(outstandingMap[customer._id] || 0) > 0
                            ? "customers-outstanding"
                            : "customers-paid"
                        }
                      >
                        {formatCurrency(
                          outstandingMap[customer._id] || 0
                        )}
                      </strong>
                    </td>

                    <td><span className={`customers-status ${customer.isActive === false ? "customers-status-inactive" : "customers-status-active"}`}>{customer.isActive === false ? "Inactive" : "Active"}</span></td>

                    <td>{formatDate(customer.createdAt)}</td>

                    <td>
                      <ActionMenu
                        label={`Actions for ${customer.name}`}
                        items={[
                          { label: "View", onSelect: () => { void openCustomerDetails(customer); } },
                          { label: "Edit", onSelect: () => openEditForm(customer) },
                          { label: customer.isActive === false ? "Reactivate" : "Deactivate", destructive: customer.isActive !== false, onSelect: () => { void toggleCustomerStatus(customer); } },
                        ]}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {showForm && (
        <div className="customers-modal-backdrop">
          <div className="customers-modal">
            <div className="customers-modal-header">
              <div>
                <h2>
                  {editingCustomer ? "Edit Customer" : "Add Customer"}
                </h2>

                <p>
                  {editingCustomer
                    ? "Update customer information."
                    : "Add a customer to your IntelliBill directory."}
                </p>
              </div>

              <button
                className="customers-modal-close"
                onClick={closeForm}
                disabled={saving}
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate>
              <div className="customers-form-grid">
                <label>
                  <span>Name *</span>

                  <input
                    id="customer-name"
                    type="text"
                    className={invalidFields.name ? "customers-input-invalid" : ""}
                    style={invalidFields.name ? { borderColor: "#dc2626", boxShadow: "0 0 0 1px #dc2626" } : undefined}
                    aria-invalid={!!invalidFields.name}
                    value={form.name}
                    onChange={(event) => {
                      setForm({ ...form, name: event.target.value });
                      if (event.target.value.trim()) setInvalidFields((current) => ({ ...current, name: false }));
                    }}
                    placeholder="Customer name"
                    required
                  />
                </label>

                <label>
                  <span>Phone *</span>

                  <input
                    id="customer-phone"
                    type="tel"
                    className={invalidFields.phone ? "customers-input-invalid" : ""}
                    style={invalidFields.phone ? { borderColor: "#dc2626", boxShadow: "0 0 0 1px #dc2626" } : undefined}
                    aria-invalid={!!invalidFields.phone}
                    value={form.phone}
                    onChange={(event) => {
                      setForm({ ...form, phone: event.target.value });
                      if (event.target.value.trim()) setInvalidFields((current) => ({ ...current, phone: false }));
                    }}
                    placeholder="Phone number"
                    required
                  />
                </label>

                <label>
                  <span>WhatsApp Number</span>

                  <div className="customers-whatsapp-input" style={{ display: "flex", gap: 8 }}>
                    <input
                      type="tel"
                      value={form.whatsappNumber}
                      onChange={(event) =>
                        setForm({ ...form, whatsappNumber: event.target.value })
                      }
                      placeholder="WhatsApp number"
                    />
                    <button
                      type="button"
                      className="customers-secondary-btn"
                      onClick={() => setForm((current) => ({ ...current, whatsappNumber: current.phone }))}
                      disabled={!form.phone.trim()}
                      style={{ whiteSpace: "nowrap" }}
                    >
                      Copy phone
                    </button>
                  </div>
                </label>

                <label className="customers-form-full" style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                  <input
                    type="checkbox"
                    checked={form.whatsappRemindersOptIn}
                    onChange={(event) => setForm({ ...form, whatsappRemindersOptIn: event.target.checked })}
                    style={{ width: 16, height: 16, marginTop: 3 }}
                  />
                  <span>
                    <strong>Customer has agreed to receive WhatsApp reminders</strong>
                    <small style={{ display: "block", fontWeight: 400, marginTop: 4 }}>
                      Enable only after the customer has explicitly agreed. STOP replies will disable messages.
                    </small>
                  </span>
                </label>

                <label>
                  <span>Email</span>

                  <input
                    type="email"
                    value={form.email}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        email: event.target.value,
                      })
                    }
                    placeholder="customer@example.com"
                  />
                </label>

                <label>
                  <span>GST Number</span>

                  <input
                    type="text"
                    value={form.gstNumber}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        gstNumber: event.target.value.toUpperCase(),
                      })
                    }
                    placeholder="GSTIN"
                  />
                </label>

                <label className="customers-form-full">
                  <span>Address</span>

                  <textarea
                    value={form.address}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        address: event.target.value,
                      })
                    }
                    placeholder="Customer address"
                    rows={3}
                  />
                </label>
              </div>

              <div className="customers-modal-footer">
                <button
                  type="button"
                  className="customers-cancel-btn"
                  onClick={closeForm}
                  disabled={saving}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="customers-primary-btn"
                  disabled={saving}
                >
                  {saving
                    ? "Saving..."
                    : editingCustomer
                    ? "Update Customer"
                    : "Save Customer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedCustomer && (
        <div className="customers-modal-backdrop">
          <div className="customers-modal customers-details-modal">
            <div className="customers-modal-header">
              <div className="customers-details-heading">
                <span className="customers-large-avatar">
                  {selectedCustomer.name.charAt(0).toUpperCase()}
                </span>

                <div>
                  <h2>{selectedCustomer.name}</h2>
                  <p>Customer details and account summary</p>
                </div>
              </div>

              <button
                className="customers-modal-close"
                onClick={() => {
                  setSelectedCustomer(null);
                  setSummary(null);
                }}
              >
                ×
              </button>
            </div>

            <div className="customers-details-info">
              <div>
                <span>Phone</span>
                <strong>{selectedCustomer.phone || "—"}</strong>
              </div>

              <div>
                <span>WhatsApp</span>
                <strong>
                  {selectedCustomer.whatsappNumber || "—"}
                </strong>
              </div>

              <div>
                <span>Email</span>
                <strong>{selectedCustomer.email || "—"}</strong>
              </div>

              <div>
                <span>GSTIN</span>
                <strong>{selectedCustomer.gstNumber || "—"}</strong>
              </div>

              <div className="customers-details-address">
                <span>Address</span>
                <strong>{selectedCustomer.address || "—"}</strong>
              </div>
            </div>

            <div className="customers-summary-section">
              <h3>Account Summary</h3>

              {summaryLoading ? (
                <div className="customers-summary-loading">
                  Loading account summary...
                </div>
              ) : summary ? (
                <div className="customers-summary-grid">
                  <div>
                    <span>Total Invoices</span>
                    <strong>{summary.totalInvoices}</strong>
                  </div>

                  <div>
                    <span>Total Sales</span>
                    <strong>
                      {formatCurrency(summary.totalSales)}
                    </strong>
                  </div>

                  <div>
                    <span>Total Paid</span>
                    <strong className="customers-paid">
                      {formatCurrency(summary.totalPaid)}
                    </strong>
                  </div>

                  <div>
                    <span>Outstanding</span>
                    <strong className="customers-outstanding">
                      {formatCurrency(summary.totalOutstanding)}
                    </strong>
                  </div>
                </div>
              ) : (
                <div className="customers-summary-loading">
                  No summary available.
                </div>
              )}
            </div>

            <div className="customers-modal-footer">
              <button
                className="customers-cancel-btn"
                onClick={() => {
                  setSelectedCustomer(null);
                  setSummary(null);
                }}
              >
                Close
              </button>

              <button
                className="customers-primary-btn"
                onClick={() => {
                  setSelectedCustomer(null);
                  openEditForm(selectedCustomer);
                }}
              >
                Edit Customer
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}