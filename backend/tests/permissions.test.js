const test = require("node:test");
const assert = require("node:assert/strict");
const { PERMISSIONS: P, hasPermission, normalizeRole } = require("../config/permissions");

test("admin has every defined permission", () => {
  const permissions = Object.values(P);
  for (const permission of permissions) {
    assert.equal(hasPermission("admin", permission), true, permission);
  }
});

test("manager can operate the business but cannot manage users or security settings", () => {
  assert.equal(hasPermission("manager", P.INVOICES_CREATE), true);
  assert.equal(hasPermission("manager", P.PURCHASES_PAYMENT), true);
  assert.equal(hasPermission("manager", P.REPORTS_VIEW), true);
  assert.equal(hasPermission("manager", P.USERS_MANAGE), false);
  assert.equal(hasPermission("manager", P.SETTINGS_MANAGE), false);
  assert.equal(hasPermission("manager", P.WHATSAPP_SETTINGS), false);
});

test("staff has routine sales access but no sensitive financial or admin access", () => {
  assert.equal(hasPermission("staff", P.INVOICES_CREATE), true);
  assert.equal(hasPermission("staff", P.CUSTOMERS_VIEW), true);
  assert.equal(hasPermission("staff", P.PRODUCTS_VIEW), true);
  assert.equal(hasPermission("staff", P.INVOICES_PAYMENT), false);
  assert.equal(hasPermission("staff", P.REPORTS_VIEW), false);
  assert.equal(hasPermission("staff", P.LEDGER_VIEW), false);
  assert.equal(hasPermission("staff", P.USERS_MANAGE), false);
});

test("unknown roles and permissions are denied", () => {
  assert.equal(normalizeRole("owner"), null);
  assert.equal(hasPermission("owner", P.INVOICES_VIEW), false);
  assert.equal(hasPermission("staff", "users:delete"), false);
});

test("all roles share company-wide read access while write permissions remain role-specific", () => {
  const roles = ["admin", "manager", "staff"];
  const sharedReadPermissions = [
    P.CUSTOMERS_VIEW,
    P.PRODUCTS_VIEW,
    P.INVOICES_VIEW,
    P.SUPPLIERS_VIEW,
    P.PURCHASES_VIEW,
  ];

  for (const role of roles) {
    for (const permission of sharedReadPermissions) {
      assert.equal(
        hasPermission(role, permission),
        true,
        `${role} should see shared company records with ${permission}`
      );
    }
  }

  // Staff can create routine sales, but cannot administer master data or
  // perform sensitive financial actions. Managers can operate these areas.
  assert.equal(hasPermission("staff", P.INVOICES_CREATE), true);
  assert.equal(hasPermission("manager", P.INVOICES_PAYMENT), true);
  assert.equal(hasPermission("staff", P.INVOICES_PAYMENT), false);
  assert.equal(hasPermission("staff", P.PRODUCTS_CREATE), false);
  assert.equal(hasPermission("staff", P.PRODUCTS_UPDATE), false);
  assert.equal(hasPermission("staff", P.PURCHASES_CREATE), false);
  assert.equal(hasPermission("staff", P.PURCHASES_PAYMENT), false);
  assert.equal(hasPermission("staff", P.LEDGER_VIEW), false);
  assert.equal(hasPermission("staff", P.REPORTS_VIEW), false);
  assert.equal(hasPermission("manager", P.USERS_MANAGE), false);
  assert.equal(hasPermission("manager", P.SETTINGS_MANAGE), false);
});
