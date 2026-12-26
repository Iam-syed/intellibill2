const express = require("express");
const router = express.Router();
const {
  createProduct, getProducts, getProduct, updateProduct, deleteProduct,
} = require("../controllers/productController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");

router.use(protect);
router.post("/", authorize(P.PRODUCTS_CREATE), createProduct);
router.get("/", authorize(P.PRODUCTS_VIEW), getProducts);
router.get("/:id", authorize(P.PRODUCTS_VIEW), getProduct);
router.put("/:id", authorize(P.PRODUCTS_UPDATE), updateProduct);
router.delete("/:id", authorize(P.PRODUCTS_DELETE), deleteProduct);
module.exports = router;