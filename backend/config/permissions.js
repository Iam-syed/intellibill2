const PERMISSIONS = Object.freeze({
  DASHBOARD_VIEW: "dashboard:view",
  CUSTOMERS_VIEW: "customers:view",
  CUSTOMERS_CREATE: "customers:create",
  CUSTOMERS_UPDATE: "customers:update",
  CUSTOMERS_DELETE: "customers:delete",
  PRODUCTS_VIEW: "products:view",
  PRODUCTS_CREATE: "products:create",
  PRODUCTS_UPDATE: "products:update",
  PRODUCTS_DELETE: "products:delete",
  INVOICES_VIEW: "invoices:view",
  INVOICES_CREATE: "invoices:create",
  INVOICES_UPDATE: "invoices:update",
  INVOICES_PAYMENT: "invoices:payment",
  EXPENSES_VIEW: "expenses:view",
  EXPENSES_CREATE: "expenses:create",
  SUPPLIERS_VIEW: "suppliers:view",
  SUPPLIERS_CREATE: "suppliers:create",
  SUPPLIERS_UPDATE: "suppliers:update",
  SUPPLIERS_DELETE: "suppliers:delete",
  PURCHASES_VIEW: "purchases:view",
  PURCHASES_CREATE: "purchases:create",
  PURCHASES_PAYMENT: "purchases:payment",
  RETURNS_CREATE: "returns:create",
  LEDGER_VIEW: "ledger:view",
  LEDGER_MANAGE: "ledger:manage",
  ADVANCES_VIEW: "advances:view",
  ADVANCES_MANAGE: "advances:manage",
  REPORTS_VIEW: "reports:view",
  SETTINGS_VIEW: "settings:view",
  SETTINGS_MANAGE: "settings:manage",
  USERS_MANAGE: "users:manage",
  WHATSAPP_USE: "whatsapp:use",
  WHATSAPP_SETTINGS: "whatsapp:settings",
});

const ALL_PERMISSIONS = Object.freeze(Object.values(PERMISSIONS));

const ROLE_PERMISSIONS = Object.freeze({
  admin: ALL_PERMISSIONS,
  manager: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.CUSTOMERS_VIEW, PERMISSIONS.CUSTOMERS_CREATE,
    PERMISSIONS.CUSTOMERS_UPDATE, PERMISSIONS.CUSTOMERS_DELETE,
    PERMISSIONS.PRODUCTS_VIEW, PERMISSIONS.PRODUCTS_CREATE,
    PERMISSIONS.PRODUCTS_UPDATE, PERMISSIONS.PRODUCTS_DELETE,
    PERMISSIONS.INVOICES_VIEW, PERMISSIONS.INVOICES_CREATE,
    PERMISSIONS.INVOICES_UPDATE, PERMISSIONS.INVOICES_PAYMENT,
    PERMISSIONS.EXPENSES_VIEW, PERMISSIONS.EXPENSES_CREATE,
    PERMISSIONS.SUPPLIERS_VIEW, PERMISSIONS.SUPPLIERS_CREATE,
    PERMISSIONS.SUPPLIERS_UPDATE, PERMISSIONS.SUPPLIERS_DELETE,
    PERMISSIONS.PURCHASES_VIEW, PERMISSIONS.PURCHASES_CREATE,
    PERMISSIONS.PURCHASES_PAYMENT, PERMISSIONS.RETURNS_CREATE,
    PERMISSIONS.LEDGER_VIEW, PERMISSIONS.LEDGER_MANAGE,
    PERMISSIONS.ADVANCES_VIEW, PERMISSIONS.ADVANCES_MANAGE,
    PERMISSIONS.REPORTS_VIEW, PERMISSIONS.SETTINGS_VIEW,
    PERMISSIONS.WHATSAPP_USE,
  ],
  staff: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.CUSTOMERS_VIEW, PERMISSIONS.CUSTOMERS_CREATE,
    PERMISSIONS.PRODUCTS_VIEW,
    PERMISSIONS.INVOICES_VIEW, PERMISSIONS.INVOICES_CREATE,
    PERMISSIONS.SUPPLIERS_VIEW, PERMISSIONS.PURCHASES_VIEW,
    PERMISSIONS.WHATSAPP_USE,
  ],
});

const normalizeRole = role => {
  const normalized = String(role || "").trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(ROLE_PERMISSIONS, normalized)
    ? normalized
    : null;
};

const getRolePermissions = (role, customRolePermissions) => {
  const normalizedRole = normalizeRole(role);
  if (!normalizedRole) return [];
  if (normalizedRole === "admin") return ALL_PERMISSIONS;
  const custom = customRolePermissions?.[normalizedRole];
  return Array.isArray(custom) ? custom.filter(permission => ALL_PERMISSIONS.includes(permission)) : ROLE_PERMISSIONS[normalizedRole];
};

const hasPermission = (role, permission, customRolePermissions) => {
  return getRolePermissions(role, customRolePermissions).includes(permission);
};

module.exports = { PERMISSIONS, ROLE_PERMISSIONS, ALL_PERMISSIONS, normalizeRole, hasPermission };
