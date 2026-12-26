const express = require("express");
const router = express.Router();
const {
  createCustomer, getCustomers, getCustomer, updateCustomer, deleteCustomer, getCustomerSummary,
} = require("../controllers/customerController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");

router.use(protect);
router.post("/", authorize(P.CUSTOMERS_CREATE), createCustomer);
router.get("/", authorize(P.CUSTOMERS_VIEW), getCustomers);
router.get("/:id/summary", authorize(P.CUSTOMERS_VIEW), getCustomerSummary);
router.get("/:id", authorize(P.CUSTOMERS_VIEW), getCustomer);
router.put("/:id", authorize(P.CUSTOMERS_UPDATE), updateCustomer);
router.delete("/:id", authorize(P.CUSTOMERS_DELETE), deleteCustomer);
module.exports = router;