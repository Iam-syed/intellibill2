const express = require("express");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");
const { createVerifyOwner } = require("./auth");
const { parseHistoryQuery, ProcurementError, shiftDay, todayIST } = require("./validation");
const { getHistory } = require("./demandHistoryService");
const { forecastProducts } = require("./forecastService");
const Product = require("../models/Product");

function createProcurementRouter({ history = getHistory, forecast = forecastProducts, verifyOwner = createVerifyOwner(), now = () => new Date() } = {}) {
    const router = express.Router();
    router.use(protect, authorize(P.PRODUCTS_VIEW), verifyOwner);

    router.get("/products", async (req, res) => {
        res.set("Cache-Control", "no-store");
        try {
            const products = await Product.find({ user: req.procurementOwnerId })
                .select("_id name")
                .sort({ createdAt: -1 })
                .limit(1000)
                .maxTimeMS(3000)
                .lean();
            return res.json({ success: true, products });
        }
        catch {
            return res.status(503).json({ success: false, code: "PRODUCT_LIST_UNAVAILABLE", message: "Account products are temporarily unavailable." });
        }
    });

    const retrieve = single => async (req, res) => {
        res.set("Cache-Control", "no-store");
        try {
            const range = parseHistoryQuery(req.query, single ? req.params.productId : undefined, now());
            const result = await history(req.procurementOwnerId, range);
            res.json({ success: true, ...result });
        }
        catch (error) {
            if (error instanceof ProcurementError)
                return res.status(error.status).json({ success: false, code: error.code, message: error.message });
            return res.status(503).json({ success: false, code: "HISTORY_UNAVAILABLE", message: "Demand history is temporarily unavailable. No stock or business records were changed." });
        }
    };

    router.get("/products/:productId/demand-history", retrieve(true));
    router.get("/demand-history", retrieve(false));

    router.get("/forecast", async (req, res) => {
        res.set("Cache-Control", "no-store");
        try {
            const allowed = ["productIds", "from", "to", "horizon"];
            if (Object.keys(req.query || {}).some(key => !allowed.includes(key))) {
                throw new ProcurementError("INVALID_QUERY", "Only productIds, from, to and horizon are supported.");
            }
            const horizon = req.query.horizon === undefined ? 30 : Number(req.query.horizon);
            if (!Number.isInteger(horizon) || ![7, 15, 30, 60].includes(horizon)) {
                throw new ProcurementError("INVALID_HORIZON", "horizon must be 7, 15, 30 or 60 days.");
            }
            const nowValue = now();
            const yesterday = shiftDay(todayIST(nowValue), -1);
            const from = req.query.from || shiftDay(yesterday, -179);
            const to = req.query.to || yesterday;
            const range = parseHistoryQuery({
                productIds: req.query.productIds,
                from,
                to,
                minObservedDays: "14"
            }, undefined, nowValue);
            const historyResult = await history(req.procurementOwnerId, range);
            const result = forecast(historyResult.products, horizon);
            return res.json({ success: true, range: historyResult.range, source: historyResult.source, ...result });
        }
        catch (error) {
            if (error instanceof ProcurementError)
                return res.status(error.status).json({ success: false, code: error.code, message: error.message });
            return res.status(503).json({ success: false, code: "FORECAST_UNAVAILABLE", message: "Demand forecasting is temporarily unavailable. No stock or business records were changed." });
        }
    });

    return router;
}
module.exports = { createProcurementRouter, router: createProcurementRouter() };
