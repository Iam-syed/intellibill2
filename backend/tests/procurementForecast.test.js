const test = require("node:test");
const assert = require("node:assert/strict");
const {
    forecastProducts, fitRidge, metrics, MIN_TRAINING_WEEKS,
    MIN_STATISTICAL_WEEKS, MIN_SIMPLE_WEEKS, buildWeeklySeries
} = require("../procurement/forecastService");

function productWithSeries(weekCount = 30) {
    const daily = [];
    for (let week = 0; week < weekCount; week++) {
        for (let day = 0; day < 7; day++) {
            const date = new Date(Date.UTC(2026, 0, 5 + week * 7 + day)).toISOString().slice(0, 10);
            daily.push({
                date,
                quantitySold: day === 0 ? 18 + Math.floor(week / 5) + (week % 4) : null,
                observation: day === 0 ? "observed" : "missing"
            });
        }
    }
    return {
        productId: "507f1f77bcf86cd799439011",
        productName: "Test item",
        daily,
        summary: { quantityComplete: false },
        inventory: { stock: 20, reorderLevel: 5 }
    };
}

test("25+ usable weeks run Ridge Regression and compare it with a chronological baseline", () => {
    const result = forecastProducts([productWithSeries()], 30).products[0];
    assert.equal(result.status, "FORECAST_READY");
    assert.equal(result.model.trained, true);
    assert.ok(["RIDGE_REGRESSION", "MOVING_AVERAGE"].includes(result.selectedMethod));
    assert.ok(result.accuracy.ridgeRegression.mae >= 0);
    assert.ok(result.accuracy.movingAverage.mae >= 0);
    assert.equal(result.confidence, "VALIDATED");
    assert.ok(result.weeklyForecast.length >= 4);
    assert.ok(Number.isFinite(result.forecast));
    assert.ok(result.recommendation.suggestedPurchaseQuantity >= 0);
});

test("8–24 usable weeks use weighted moving average without claiming ML accuracy", () => {
    const result = forecastProducts([productWithSeries(16)], 15).products[0];
    assert.equal(result.status, "FORECAST_READY");
    assert.equal(result.selectedMethod, "WEIGHTED_MOVING_AVERAGE");
    assert.equal(result.confidence, "MEDIUM");
    assert.equal(result.model.trained, false);
    assert.equal(result.accuracy, null);
    assert.equal(result.observedSalesWeeks, 16);
    assert.ok(Number.isFinite(result.forecast));
});

test("3–7 usable weeks use a low-confidence recent average without ML accuracy", () => {
    const result = forecastProducts([productWithSeries(5)], 7).products[0];
    assert.equal(result.status, "FORECAST_READY");
    assert.equal(result.selectedMethod, "RECENT_AVERAGE");
    assert.equal(result.confidence, "LOW");
    assert.equal(result.model.trained, false);
    assert.equal(result.accuracy, null);
    assert.ok(Number.isFinite(result.forecast));
});

test("fewer than three usable weeks remain insufficient", () => {
    const result = forecastProducts([productWithSeries(MIN_SIMPLE_WEEKS - 1)], 15).products[0];
    assert.equal(result.status, "INSUFFICIENT_DATA");
    assert.equal(result.forecast, null);
    assert.equal(result.recommendation, null);
    assert.equal(result.confidence, "INSUFFICIENT");
});

test("weeks before the first recorded sale are ignored without filling them with zero", () => {
    const product = productWithSeries(16);
    const leading = [];
    for (let index = 0; index < 9 * 7; index++) {
        const date = new Date(Date.UTC(2025, 10, 3 + index)).toISOString().slice(0, 10);
        leading.push({ date, quantitySold: null, observation: "missing" });
    }
    product.daily = [...leading, ...product.daily];
    const weeks = buildWeeklySeries(product.daily);
    assert.equal(weeks.length, 16);
    const result = forecastProducts([product], 7).products[0];
    assert.equal(result.status, "FORECAST_READY");
    assert.equal(result.selectedMethod, "WEIGHTED_MOVING_AVERAGE");
});
test("an internal missing week resets the series; only the latest uninterrupted run is used", () => {
    const product = productWithSeries(30);
    for (let index = 7 * 10; index < 7 * 11; index++) {
        product.daily[index].observation = "missing";
        product.daily[index].quantitySold = null;
    }
    const result = forecastProducts([product], 7).products[0];
    assert.equal(result.status, "FORECAST_READY");
    assert.equal(result.selectedMethod, "WEIGHTED_MOVING_AVERAGE");
    assert.equal(result.observedSalesWeeks, 19);
});

test("a missing latest week or a partial latest week prevents a stale forecast", () => {
    const missing = productWithSeries(12);
    for (let index = 11 * 7; index < 12 * 7; index++) {
        missing.daily[index].observation = "missing";
        missing.daily[index].quantitySold = null;
    }
    assert.equal(forecastProducts([missing], 7).products[0].status, "INSUFFICIENT_DATA");
    const partial = productWithSeries(12);
    partial.daily[11 * 7 + 3].observation = "partial";
    assert.equal(forecastProducts([partial], 7).products[0].status, "INSUFFICIENT_DATA");
});

test("ridge fitter and error metrics handle simple numeric samples", () => {
    const model = fitRidge(Array.from({ length: 12 }, (_, index) => ({ x: [1, index], y: 2 + index * 2 })));
    assert.ok(model);
    const score = metrics([10, 20], [12, 18]);
    assert.equal(score.mae, 2);
    assert.equal(score.wape, 13.33);
});

test("unsupported forecast horizons are rejected", () => {
    assert.throws(() => forecastProducts([], 10), /horizon must be 7, 15, 30 or 60/);
});

test("tier thresholds remain explicit and ordered", () => {
    assert.equal(MIN_TRAINING_WEEKS, 25);
    assert.equal(MIN_STATISTICAL_WEEKS, 8);
    assert.equal(MIN_SIMPLE_WEEKS, 3);
});
