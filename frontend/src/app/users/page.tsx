"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent, CSSProperties } from "react";
import { getAuthToken } from "@/lib/auth";
import { ActionMenu } from "@/components/action-menu";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api";

const requestHeaders = () => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${getAuthToken() || ""}`,
});
type Role = "admin" | "manager" | "staff";
type User = { _id: string; name: string; email: string; role: Role; isActive?: boolean; createdAt?: string };
type Permission = { key: string; label: string; group: string };
type RolePermissionData = { manager: string[]; staff: string[] };

export default function UsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<Role>("staff");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [notice, setNotice] = useState("");
  const [isAddUserOpen, setIsAddUserOpen] = useState(false);
  const [statusSavingId, setStatusSavingId] = useState<string | null>(null);
  const [isPermissionsOpen, setIsPermissionsOpen] = useState(false);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [rolePermissions, setRolePermissions] = useState<RolePermissionData>({ manager: [], staff: [] });
  const [selectedPermissionRole, setSelectedPermissionRole] = useState<"manager" | "staff">("manager");
  const [permissionsLoading, setPermissionsLoading] = useState(false);
  const [permissionsSaving, setPermissionsSaving] = useState(false);

  const loadUsers = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/users`, { headers: requestHeaders() });
      const data = await response.json();
      setError("");
      if (!response.ok || !data.success) throw new Error(data.message || "Could not load users");
      setUsers(data.users || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load users");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadUsers(), 0);
    return () => window.clearTimeout(timer);
  }, [loadUsers]);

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
      if (!response.ok || !data.success) {
        if (response.status === 409 && /email|account.*exists/i.test(data.message || "")) {
          setEmailError("Email is already in use.");
          return;
        }
        throw new Error(data.message || "Could not create user");
      }
      setName("");
      setEmail("");
      setPassword("");
      setRole("staff");
      setShowPassword(false);
      setEmailError("");
      setIsAddUserOpen(false);
      setNotice("User created successfully.");
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create user");
    } finally {
      setSaving(false);
    }
  };

  const openPermissions = async () => {
    setIsPermissionsOpen(true);
    setPermissionsLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_URL}/users/permissions`, { headers: requestHeaders() });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Could not load permissions");
      setPermissions(data.permissions || []);
      setRolePermissions(data.rolePermissions || { manager: [], staff: [] });
    } catch (err) {
      setIsPermissionsOpen(false);
      setError(err instanceof Error ? err.message : "Could not load permissions");
    } finally {
      setPermissionsLoading(false);
    }
  };

  const togglePermission = (permission: string, checked: boolean) => {
    setRolePermissions(current => ({
      ...current,
      [selectedPermissionRole]: checked
        ? [...new Set([...current[selectedPermissionRole], permission])]
        : current[selectedPermissionRole].filter(item => item !== permission),
    }));
  };

  const saveRolePermissions = async () => {
    setPermissionsSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${API_URL}/users/permissions`, {
        method: "PATCH",
        headers: requestHeaders(),
        body: JSON.stringify({ role: selectedPermissionRole, permissions: rolePermissions[selectedPermissionRole] }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Could not save permissions");
      setRolePermissions(data.rolePermissions);
      setNotice(`${selectedPermissionRole === "manager" ? "Manager" : "Staff"} permissions saved.`);
      setIsPermissionsOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save permissions");
    } finally {
      setPermissionsSaving(false);
    }
  };

  const updateUserStatus = async (user: User) => {
    const isActive = user.isActive !== false;
    const action = isActive ? "deactivate" : "reactivate";
    if (!window.confirm(`Are you sure you want to ${action} ${user.name}'s account?`)) return;
    setStatusSavingId(user._id);
    setError("");
    setNotice("");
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
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
          <div>
            <h1 style={{ fontSize: 25, fontWeight: 700, margin: 0 }}>User Management</h1>
            <p style={{ color: "var(--muted-foreground, #6b7280)", marginTop: 6 }}>
              Create team accounts and control what each role can access.
            </p>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" onClick={() => { setIsAddUserOpen(open => !open); setError(""); setNotice(""); setEmailError(""); }} aria-expanded={isAddUserOpen}
              style={{ padding: "10px 16px", borderRadius: 8, border: 0, background: "#2563eb", color: "white", fontWeight: 600, cursor: "pointer" }}>
              {isAddUserOpen ? "Close" : "+ Add User"}
            </button>
            <button type="button" onClick={() => void openPermissions()}
              style={{ padding: "10px 16px", borderRadius: 8, border: "1px solid var(--border, #d1d5db)", background: "var(--card, #fff)", color: "inherit", fontWeight: 600, cursor: "pointer" }}>
              Edit Permissions
            </button>
          </div>
        </div>
      </div>

      {isPermissionsOpen && (
        <div role="presentation" onClick={() => setIsPermissionsOpen(false)}
          style={{ position: "fixed", inset: 0, zIndex: 1100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, background: "rgba(15, 23, 42, 0.58)" }}>
          <section role="dialog" aria-modal="true" aria-labelledby="permissions-title" onClick={event => event.stopPropagation()}
            style={{ ...panel, width: "100%", maxWidth: 760, maxHeight: "calc(100vh - 40px)", overflowY: "auto", margin: 0, boxShadow: "0 20px 60px rgba(0,0,0,.25)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <div>
                <h2 id="permissions-title" style={{ fontSize: 19, fontWeight: 700, margin: 0 }}>Role Permissions</h2>
                <p style={{ color: "var(--muted-foreground, #6b7280)", fontSize: 13, margin: "6px 0 0" }}>Changes apply to every user assigned to the selected role.</p>
              </div>
              <button type="button" onClick={() => setIsPermissionsOpen(false)} aria-label="Close permissions" style={{ padding: "6px 10px", border: "1px solid var(--border, #d1d5db)", borderRadius: 8, background: "transparent", color: "inherit", cursor: "pointer" }}>✕</button>
            </div>
            <div style={{ marginTop: 16, padding: 12, borderRadius: 9, background: "var(--background, #f8fafc)", border: "1px solid var(--border, #e5e7eb)" }}>
              <strong>Admin</strong><span style={{ marginLeft: 8, color: "#15803d", fontSize: 13, fontWeight: 600 }}>All permissions — locked</span>
              <p style={{ margin: "5px 0 0", fontSize: 13, color: "var(--muted-foreground, #6b7280)" }}>Admin always has full access. These permissions cannot be changed.</p>
            </div>
            <div style={{ display: "flex", gap: 8, margin: "16px 0" }}>
              {(["manager", "staff"] as const).map(item => (
                <button key={item} type="button" onClick={() => setSelectedPermissionRole(item)}
                  aria-pressed={selectedPermissionRole === item}
                  style={{ padding: "9px 16px", borderRadius: 8, border: "1px solid var(--border, #d1d5db)", background: selectedPermissionRole === item ? "#2563eb" : "transparent", color: selectedPermissionRole === item ? "#fff" : "inherit", fontWeight: 600, cursor: "pointer" }}>
                  {item === "manager" ? "Manager" : "Staff"}
                </button>
              ))}
            </div>
            {permissionsLoading ? <p>Loading permissions...</p> : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 12 }}>
                {Array.from(new Set(permissions.map(permission => permission.group))).map(group => (
                  <div key={group} style={{ border: "1px solid var(--border, #e5e7eb)", borderRadius: 10, padding: 12 }}>
                    <h3 style={{ margin: "0 0 10px", fontSize: 14, fontWeight: 700 }}>{group}</h3>
                    <div style={{ display: "grid", gap: 9 }}>
                      {permissions.filter(permission => permission.group === group).map(permission => (
                        <label key={permission.key} style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 13, cursor: "pointer" }}>
                          <input type="checkbox" checked={rolePermissions[selectedPermissionRole].includes(permission.key)}
                            onChange={event => togglePermission(permission.key, event.target.checked)} />
                          {permission.label}
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
              <button type="button" onClick={() => setIsPermissionsOpen(false)} style={{ padding: "10px 15px", borderRadius: 8, border: "1px solid var(--border, #d1d5db)", background: "transparent", color: "inherit", cursor: "pointer" }}>Cancel</button>
              <button type="button" disabled={permissionsLoading || permissionsSaving} onClick={() => void saveRolePermissions()}
                style={{ padding: "10px 16px", borderRadius: 8, border: 0, background: "#2563eb", color: "#fff", fontWeight: 600, cursor: permissionsSaving ? "wait" : "pointer" }}>
                {permissionsSaving ? "Saving..." : "Save Permissions"}
              </button>
            </div>
          </section>
        </div>
      )}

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
            <input style={{ ...field, borderColor: emailError ? "#dc2626" : "var(--border, #d1d5db)" }} type="email" name="new-user-email" autoComplete="off" value={email} aria-invalid={Boolean(emailError)} aria-describedby={emailError ? "add-user-email-error" : undefined} onChange={e => { setEmail(e.target.value); setEmailError(""); }} required />
            {emailError && <span id="add-user-email-error" role="alert" style={{ color: "#b91c1c", fontSize: 12, fontWeight: 600 }}>{emailError}</span>}
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 13 }}>Temporary password
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <input style={{ ...field, flex: 1, minWidth: 0 }} type={showPassword ? "text" : "password"} name="new-user-password" autoComplete="new-password" minLength={8} value={password} onChange={e => setPassword(e.target.value)} required />
              <button type="button" onClick={() => setShowPassword(visible => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}
                style={{ flexShrink: 0, padding: "10px 12px", border: "1px solid var(--border, #d1d5db)", borderRadius: 8, background: "var(--background, #fff)", color: "inherit", cursor: "pointer", fontSize: 13 }}>
                {showPassword ? "Hide" : "Show"}
              </button>
            </span>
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
                  <td style={{ padding: 10, borderBottom: "1px solid var(--border, #e5e7eb)" }}>
                    <ActionMenu
                      label={`Actions for ${user.name}`}
                      disabled={statusSavingId === user._id}
                      items={[
                        {
                          label: statusSavingId === user._id
                            ? "Updating..."
                            : user.isActive === false
                              ? "Reactivate account"
                              : "Deactivate account",
                          positive: user.isActive === false,
                          destructive: user.isActive !== false,
                          disabled: statusSavingId === user._id,
                          onSelect: () => { void updateUserStatus(user); },
                        },
                      ]}
                    />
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
