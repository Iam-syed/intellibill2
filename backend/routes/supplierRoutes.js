const express = require("express");
const router = express.Router();
const {
  createSupplier, getSuppliers, getSupplierById, updateSupplier, deleteSupplier, getSupplierSummary,
} = require("../controllers/supplierController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");

router.use(protect);
router.post("/", authorize(P.SUPPLIERS_CREATE), createSupplier);
router.get("/", authorize(P.SUPPLIERS_VIEW), getSuppliers);
router.get("/:id/summary", authorize(P.SUPPLIERS_VIEW), getSupplierSummary);
router.get("/:id", authorize(P.SUPPLIERS_VIEW), getSupplierById);
router.put("/:id", authorize(P.SUPPLIERS_UPDATE), updateSupplier);
router.delete("/:id", authorize(P.SUPPLIERS_DELETE), deleteSupplier);
module.exports = router;