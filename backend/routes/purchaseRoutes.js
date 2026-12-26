const express = require("express");
const router = express.Router();
const {
  createPurchase, getPurchases, getPurchaseById, addPayment, scanPurchaseBill, confirmOcrPurchase,
} = require("../controllers/purchaseController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { uploadBill } = require("../middleware/uploadMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");

router.use(protect);
router.post("/", authorize(P.PURCHASES_CREATE), createPurchase);
router.get("/", authorize(P.PURCHASES_VIEW), getPurchases);
router.get("/:id", authorize(P.PURCHASES_VIEW), getPurchaseById);
router.post("/:id/payment", authorize(P.PURCHASES_PAYMENT), addPayment);
router.post("/ocr", authorize(P.PURCHASES_CREATE), uploadBill.single("bill"), scanPurchaseBill);
router.post("/confirm-ocr", authorize(P.PURCHASES_CREATE), confirmOcrPurchase);
module.exports = router;