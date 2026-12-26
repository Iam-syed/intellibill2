"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, CSSProperties } from "react";
import { getAuthToken } from "@/lib/auth";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api";

const requestHeaders = () => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${getAuthToken() || ""}`,
});
type Role = "admin" | "manager" | "staff";
type User = { _id: string; name: string; email: string; role: Role; isActive?: boolean; createdAt?: string };

export default function UsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("staff");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [isAddUserOpen, setIsAddUserOpen] = useState(false);
  const [openMenuUserId, setOpenMenuUserId] = useState<string | null>(null);
  const [statusSavingId, setStatusSavingId] = useState<string | null>(null);
  const actionMenuRef = useRef<HTMLTableCellElement | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_URL}/users`, { headers: requestHeaders() });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Could not load users");
      setUsers(data.users || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load users");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadUsers(); }, [loadUsers]);

  useEffect(() => {
    if (!openMenuUserId) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !actionMenuRef.current?.contains(event.target)) {
        setOpenMenuUserId(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenuUserId(null);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenuUserId]);

  const createUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${API_URL}/users`, {
        method: "POST",
        headers: requestHeaders(),
        body: JSON.stringify({ name, email, password, role }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Could not create user");
      setName("");
      setEmail("");
      setPassword("");
      setRole("staff");
      setIsAddUserOpen(false);
      setNotice("User created successfully.");
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create user");
    } finally {
      setSaving(false);
    }
  };

  const updateUserStatus = async (user: User) => {
    const isActive = user.isActive !== false;
    const action = isActive ? "deactivate" : "reactivate";
    if (!window.confirm(`Are you sure you want to ${action} ${user.name}'s account?`)) return;
    setStatusSavingId(user._id);
    setError("");
    setNotice("");
    setOpenMenuUserId(null);
    try {
      const response = await fetch(`${API_URL}/users/${user._id}/status`, {
        method: "PATCH",
        headers: requestHeaders(),
        body: JSON.stringify({ isActive: !isActive }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || `Could not ${action} account`);
      setNotice(`Account ${isActive ? "deactivated" : "reactivated"} successfully.`);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not ${action} account`);
    } finally {
      setStatusSavingId(null);
    }
  };

  const panel: CSSProperties = {
    background: "var(--card, #fff)",
    border: "1px solid var(--border, #e5e7eb)",
    borderRadius: 14,
    padding: 20,
    marginBottom: 20,
  };
  const field: CSSProperties = {
    width: "100%",
    padding: "10px 12px",
    border: "1px solid var(--border, #d1d5db)",
    borderRadius: 8,
    background: "var(--background, #fff)",
    color: "inherit",
  };

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto" }}>
      <div style={{ marginBottom: 22 }}>
        <h1 style={{ fontSize: 25, fontWeight: 700, margin: 0 }}>User Management</h1>
        <p style={{ color: "var(--muted-foreground, #6b7280)", marginTop: 6 }}>
          Create team accounts and control what each role can access.
        </p>
        <div style={{ marginTop: 14 }}>
          <button
            type="button"
            onClick={() => { setIsAddUserOpen(open => !open); setError(""); setNotice(""); }}
            aria-expanded={isAddUserOpen}
            style={{ padding: "10px 16px", borderRadius: 8, border: 0, background: "#2563eb", color: "white", fontWeight: 600, cursor: "pointer" }}
          >
            {isAddUserOpen ? "Close" : "+ Add User"}
          </button>
        </div>
      </div>

      {error && <div role="alert" style={{ ...panel, color: "#b91c1c", borderColor: "#fecaca" }}>{error}</div>}
      {notice && <div role="status" style={{ ...panel, color: "#15803d", borderColor: "#bbf7d0" }}>{notice}</div>}

      {isAddUserOpen && (
        <div
          role="presentation"
          onClick={() => setIsAddUserOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
            background: "rgba(15, 23, 42, 0.55)",
            overflowY: "auto",
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-user-title"
            onClick={event => event.stopPropagation()}
            style={{
              ...panel,
              width: "100%",
              maxWidth: 760,
              maxHeight: "calc(100vh - 40px)",
              overflowY: "auto",
              margin: "auto",
              boxShadow: "0 20px 60px rgba(0, 0, 0, 0.22)",
            }}
          >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <h2 id="add-user-title" style={{ fontSize: 17, fontWeight: 650, marginTop: 0 }}>Add a user</h2>
          <button type="button" onClick={() => setIsAddUserOpen(false)} aria-label="Close add user modal" style={{ padding: "6px 10px", border: "1px solid var(--border, #d1d5db)", borderRadius: 8, background: "transparent", color: "inherit", cursor: "pointer" }}>✕</button>
        </div>
        <form onSubmit={createUser} autoComplete="off" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 }}>
          <label style={{ display: "grid", gap: 6, fontSize: 13 }}>Full name
            <input style={field} value={name} onChange={e => setName(e.target.value)} required />
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 13 }}>Email
            <input style={field} type="email" name="new-user-email" autoComplete="off" value={email} onChange={e => setEmail(e.target.value)} required />
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 13 }}>Temporary password
            <input style={field} type="password" name="new-user-password" autoComplete="new-password" minLength={8} value={password} onChange={e => setPassword(e.target.value)} required />
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 13 }}>Role
            <select style={field} value={role} onChange={e => setRole(e.target.value as Role)}>
              <option value="staff">Staff</option>
              <option value="manager">Manager</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <div style={{ display: "flex", alignItems: "end" }}>
            <button type="submit" disabled={saving} style={{ padding: "11px 18px", borderRadius: 8, border: 0, background: "#2563eb", color: "white", fontWeight: 600, cursor: saving ? "wait" : "pointer" }}>
              {saving ? "Creating..." : "Create user"}
            </button>
          </div>
        </form>
          </section>
        </div>
      )}

      <section style={panel}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 12 }}>
          <h2 style={{ fontSize: 17, fontWeight: 650, margin: 0 }}>Team accounts</h2>
          <button type="button" onClick={() => void loadUsers()} style={{ padding: "8px 12px", borderRadius: 8, border: "1px solid var(--border, #d1d5db)", background: "transparent", color: "inherit" }}>Refresh</button>
        </div>
        {loading ? <p>Loading users...</p> : users.length === 0 ? <p>No users found.</p> : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
              <thead><tr>
                <th style={{ padding: 10, borderBottom: "1px solid var(--border, #e5e7eb)" }}>Name</th>
                <th style={{ padding: 10, borderBottom: "1px solid var(--border, #e5e7eb)" }}>Email</th>
                <th style={{ padding: 10, borderBottom: "1px solid var(--border, #e5e7eb)" }}>Role</th>
                <th style={{ padding: 10, borderBottom: "1px solid var(--border, #e5e7eb)" }}>Status</th>
                <th style={{ padding: 10, borderBottom: "1px solid var(--border, #e5e7eb)", width: 56 }}></th>
              </tr></thead>
              <tbody>{users.map(user => (
                <tr key={user._id}>
                  <td style={{ padding: 10, borderBottom: "1px solid var(--border, #e5e7eb)" }}>{user.name}</td>
                  <td style={{ padding: 10, borderBottom: "1px solid var(--border, #e5e7eb)" }}>{user.email}</td>
                  <td style={{ padding: 10, borderBottom: "1px solid var(--border, #e5e7eb)" }}>
                    {user.role.charAt(0).toUpperCase() + user.role.slice(1)}
                  </td>
                  <td style={{ padding: 10, borderBottom: "1px solid var(--border, #e5e7eb)" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: user.isActive === false ? "#b91c1c" : "#15803d", fontSize: 13, fontWeight: 600 }}>
                      <span style={{ width: 7, height: 7, borderRadius: "50%", background: user.isActive === false ? "#dc2626" : "#16a34a" }} />
                      {user.isActive === false ? "Deactivated" : "Active"}
                    </span>
                  </td>
                  <td style={{ padding: 10, borderBottom: "1px solid var(--border, #e5e7eb)", position: "relative" }}>
                    <button
                      type="button"
                      aria-label={`Actions for ${user.name}`}
                      aria-haspopup="menu"
                      aria-expanded={openMenuUserId === user._id}
                      disabled={statusSavingId === user._id}
                      onClick={() => setOpenMenuUserId(current => current === user._id ? null : user._id)}
                      style={{ border: "1px solid var(--border, #d1d5db)", borderRadius: 8, background: "transparent", color: "inherit", width: 34, height: 34, cursor: "pointer", fontSize: 20, lineHeight: 1 }}
                    >⋮</button>
                    {openMenuUserId === user._id && (
                      <div role="menu" style={{ position: "absolute", right: 8, top: 44, zIndex: 20, minWidth: 150, padding: 5, border: "1px solid var(--border, #e5e7eb)", borderRadius: 9, background: "var(--card, #fff)", boxShadow: "0 8px 24px rgba(0,0,0,.14)" }}>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => void updateUserStatus(user)}
                          style={{ display: "block", width: "100%", padding: "9px 10px", border: 0, borderRadius: 6, background: "transparent", color: user.isActive === false ? "#15803d" : "#b91c1c", textAlign: "left", cursor: "pointer" }}
                        >{statusSavingId === user._id ? "Updating..." : user.isActive === false ? "Reactivate account" : "Deactivate account"}</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
