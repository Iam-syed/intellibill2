const test = require("node:test");
const assert = require("node:assert/strict");
const { forecastProducts, fitRidge, metrics, MIN_TRAINING_DAYS } = require("../procurement/forecastService");

function productWithSeries(length = 90) {
    const daily = Array.from({ length }, (_, index) => ({
        date: new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10),
        quantitySold: 12 + Math.floor(index / 12) + (index % 5),
        observation: "observed"
    }));
    return {
        productId: "507f1f77bcf86cd799439011",
        productName: "Test item",
        daily,
        summary: { quantityComplete: true },
        inventory: { stock: 20, reorderLevel: 5 }
    };
}

test("ridge regression trains and produces a finite forecast for complete daily history", () => {
    const result = forecastProducts([productWithSeries()], 30).products[0];
    assert.equal(result.status, "FORECAST_READY");
    assert.equal(result.model.trained, true);
    assert.ok(result.accuracy.ridgeRegression.mae >= 0);
    assert.ok(result.accuracy.movingAverage.mae >= 0);
    assert.equal(result.dailyForecast.length, 30);
    assert.ok(Number.isFinite(result.forecast));
    assert.ok(result.recommendation.suggestedPurchaseQuantity >= 0);
});

test("missing dates are not treated as zero demand and block model training", () => {
    const product = productWithSeries();
    product.daily[20].observation = "missing";
    product.summary.quantityComplete = false;
    const result = forecastProducts([product], 7).products[0];
    assert.equal(result.status, "INSUFFICIENT_DATA");
    assert.equal(result.model.trained, false);
    assert.equal(result.recommendation, null);
});

test("history shorter than the training threshold does not produce a forecast", () => {
    const result = forecastProducts([productWithSeries(MIN_TRAINING_DAYS - 1)], 15).products[0];
    assert.equal(result.status, "INSUFFICIENT_DATA");
    assert.equal(result.forecast, null);
});

test("ridge fitter and error metrics handle simple numeric samples", () => {
    const model = fitRidge([
        { x: [1, 0], y: 2 },
        { x: [1, 1], y: 4 },
        { x: [1, 2], y: 6 },
        { x: [1, 3], y: 8 },
        { x: [1, 4], y: 10 },
        { x: [1, 5], y: 12 },
        { x: [1, 6], y: 14 },
        { x: [1, 7], y: 16 },
        { x: [1, 8], y: 18 },
        { x: [1, 9], y: 20 },
        { x: [1, 10], y: 22 },
        { x: [1, 11], y: 24 }
    ]);
    assert.ok(model);
    const score = metrics([10, 20], [12, 18]);
    assert.equal(score.mae, 2);
    assert.equal(score.wape, 13.33);
});

test("unsupported forecast horizons are rejected", () => {
    assert.throws(() => forecastProducts([], 10), /horizon must be 7, 15, 30 or 60/);
});
