"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent, CSSProperties } from "react";
import { getAuthToken } from "@/lib/auth";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api";

const requestHeaders = () => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${getAuthToken() || ""}`,
});
type Role = "admin" | "manager" | "staff";
type User = { _id: string; name: string; email: string; role: Role; createdAt?: string };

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

  const changeRole = async (userId: string, nextRole: Role) => {
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${API_URL}/users/${userId}/role`, {
        method: "PATCH",
        headers: requestHeaders(),
        body: JSON.stringify({ role: nextRole }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Could not update role");
      setNotice("User role updated.");
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update role");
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

      {isAddUserOpen && <section style={panel}>
        <h2 style={{ fontSize: 17, fontWeight: 650, marginTop: 0 }}>Add a user</h2>
        <form onSubmit={createUser} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 }}>
          <label style={{ display: "grid", gap: 6, fontSize: 13 }}>Full name
            <input style={field} value={name} onChange={e => setName(e.target.value)} required />
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 13 }}>Email
            <input style={field} type="email" value={email} onChange={e => setEmail(e.target.value)} required />
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 13 }}>Temporary password
            <input style={field} type="password" minLength={8} value={password} onChange={e => setPassword(e.target.value)} required />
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
      </section>}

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
              </tr></thead>
              <tbody>{users.map(user => (
                <tr key={user._id}>
                  <td style={{ padding: 10, borderBottom: "1px solid var(--border, #e5e7eb)" }}>{user.name}</td>
                  <td style={{ padding: 10, borderBottom: "1px solid var(--border, #e5e7eb)" }}>{user.email}</td>
                  <td style={{ padding: 10, borderBottom: "1px solid var(--border, #e5e7eb)" }}>
                    <select aria-label={`Role for ${user.name}`} style={{ ...field, maxWidth: 150 }} value={user.role} onChange={e => void changeRole(user._id, e.target.value as Role)}>
                      <option value="admin">Admin</option>
                      <option value="manager">Manager</option>
                      <option value="staff">Staff</option>
                    </select>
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
