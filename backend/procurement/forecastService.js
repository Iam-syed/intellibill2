const MIN_TRAINING_WEEKS = 25;
const MIN_STATISTICAL_WEEKS = 8;
const MIN_SIMPLE_WEEKS = 3;
const FEATURE_WINDOW = 8;
const HOLDOUT_FRACTION = 0.2;
const RIDGE_LAMBDA = 0.15;

function mean(values) {
    return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function solveLinearSystem(matrix, vector) {
    const size = vector.length;
    const rows = matrix.map((row, index) => [...row, vector[index]]);
    for (let column = 0; column < size; column++) {
        let pivot = column;
        for (let row = column + 1; row < size; row++) {
            if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row;
        }
        if (Math.abs(rows[pivot][column]) < 1e-10) return null;
        [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
        const divisor = rows[column][column];
        for (let j = column; j <= size; j++) rows[column][j] /= divisor;
        for (let row = 0; row < size; row++) {
            if (row === column) continue;
            const factor = rows[row][column];
            for (let j = column; j <= size; j++) rows[row][j] -= factor * rows[column][j];
        }
    }
    return rows.map(row => row[size]);
}

function buildWeeklySeries(daily) {
    const buckets = [];
    for (let start = 0; start + 7 <= daily.length; start += 7) {
        buckets.push(daily.slice(start, start + 7));
    }
    if (!buckets.length) return [];
    const lastBucket = buckets[buckets.length - 1];
    if (lastBucket.some(day => day.observation === "invalid" || day.observation === "partial")) return null;
    if (!lastBucket.some(day => day.observation === "observed"
        && Number.isFinite(day.quantitySold) && day.quantitySold > 0)) return null;

    // Use only the latest uninterrupted run of observed weeks. Earlier gaps reset
    // the run; they are never converted to zero or bridged into the training set.
    let latestRun = [];
    for (const bucket of buckets) {
        if (bucket.some(day => day.observation === "invalid" || day.observation === "partial")) {
            latestRun = [];
            continue;
        }
        const observed = bucket.filter(day => day.observation === "observed"
            && Number.isFinite(day.quantitySold) && day.quantitySold > 0);
        if (!observed.length) {
            latestRun = [];
            continue;
        }
        const quantity = observed.reduce((sum, day) => sum + day.quantitySold, 0);
        if (!Number.isFinite(quantity) || quantity <= 0 || quantity > Number.MAX_SAFE_INTEGER) {
            latestRun = [];
            continue;
        }
        latestRun.push({ weekStart: bucket[0].date, quantitySold: quantity, salesDays: observed.length });
    }
    return latestRun;
}

function featuresAt(values, index, scale, seriesLength = values.length) {
    const recent4 = values.slice(index - 4, index);
    const recent8 = values.slice(index - 8, index);
    return [1, index / Math.max(seriesLength, 1), values[index - 1] / scale,
        values[index - 4] / scale, mean(recent4) / scale, mean(recent8) / scale];
}

function makeSamples(values, endIndex, scale) {
    const samples = [];
    for (let index = FEATURE_WINDOW; index < endIndex; index++) {
        samples.push({ x: featuresAt(values, index, scale), y: values[index] / scale });
    }
    return samples;
}

function fitRidge(samples) {
    if (samples.length < 12) return null;
    const columns = samples[0].x.length;
    const matrix = Array.from({ length: columns }, () => Array(columns).fill(0));
    const vector = Array(columns).fill(0);
    for (const sample of samples) {
        for (let row = 0; row < columns; row++) {
            vector[row] += sample.x[row] * sample.y;
            for (let column = 0; column < columns; column++) matrix[row][column] += sample.x[row] * sample.x[column];
        }
    }
    for (let index = 1; index < columns; index++) matrix[index][index] += RIDGE_LAMBDA;
    const weights = solveLinearSystem(matrix, vector);
    return weights ? { weights } : null;
}

function predict(model, features, scale) {
    const value = model.weights.reduce((sum, weight, index) => sum + weight * features[index], 0) * scale;
    return Math.max(0, Number.isFinite(value) ? value : 0);
}

function metrics(actual, predicted) {
    const absoluteError = actual.reduce((sum, value, index) => sum + Math.abs(value - predicted[index]), 0);
    const denominator = actual.reduce((sum, value) => sum + Math.abs(value), 0);
    return {
        mae: Number((absoluteError / Math.max(actual.length, 1)).toFixed(3)),
        wape: denominator > 0 ? Number((absoluteError / denominator * 100).toFixed(2)) : null,
        observations: actual.length
    };
}

function movingAverage(values, window = 4) {
    return mean(values.slice(-window));
}

function weightedMovingAverage(values, window = 4) {
    const recent = values.slice(-window);
    const weightTotal = recent.length * (recent.length + 1) / 2;
    return recent.reduce((sum, value, index) => sum + value * (index + 1), 0) / weightTotal;
}

function forecastOneProduct(product, horizon) {
    const daily = product.daily || [];
    const weeks = buildWeeklySeries(daily);
    const inventory = product.inventory || {};
    const currentStock = Number.isFinite(inventory.stock) && inventory.stock >= 0 ? inventory.stock : null;
    const reorderLevel = Number.isFinite(inventory.reorderLevel) && inventory.reorderLevel >= 0 ? inventory.reorderLevel : 0;
    const observedSalesWeeks = weeks ? weeks.length : 0;
    const demoHistory = Boolean(product.dataQuality?.demoFixturesIncluded);

    const insufficient = (reason) => ({
        productId: product.productId, productName: product.productName,
        status: "INSUFFICIENT_DATA", forecast: null, weeklyForecast: null,
        observedSalesWeeks,
        model: { name: "Ridge Regression", trained: false, reason },
        baseline: { name: "Moving average", available: false },
        accuracy: null, confidence: "INSUFFICIENT", selectedMethod: null,
        inventory: { currentStock, reorderLevel, incomingStock: null, incomingStockKnown: false },
        recommendation: null, dataQuality: product.dataQuality, demoHistory
    });

    if (!weeks || observedSalesWeeks < MIN_SIMPLE_WEEKS) {
        return insufficient(weeks
            ? `At least ${MIN_SIMPLE_WEEKS} consecutive usable weekly sales buckets are required. Weeks without recorded sales are not filled with zero.`
            : "The history contains a missing, partial or invalid weekly bucket. Missing sales are not assumed to be zero.");
    }

    const values = weeks.map(week => week.quantitySold);
    let selectedMethod, selectedModel = null, confidence, accuracy = null;
    let modelDetails = { name: "Ridge Regression", trained: false, reason: "ML is reserved for products with at least 25 consecutive usable weeks." };
    let baseline = { name: "4-week moving average", available: false };
    let weeklyPrediction;

    if (values.length >= MIN_TRAINING_WEEKS) {
        const holdoutSize = Math.max(5, Math.floor(values.length * HOLDOUT_FRACTION));
        const split = values.length - holdoutSize;
        const trainingScale = Math.max(mean(values.slice(0, split)), 1);
        const trainSamples = makeSamples(values, split, trainingScale);
        const validationSamples = [];
        for (let index = Math.max(FEATURE_WINDOW, split); index < values.length; index++) {
            validationSamples.push({ actual: values[index], features: featuresAt(values, index, trainingScale) });
        }
        const model = fitRidge(trainSamples);
        if (!model || validationSamples.length < 5) {
            return insufficient("Not enough training samples after the chronological validation split.");
        }
        const actual = validationSamples.map(item => item.actual);
        const mlPredictions = validationSamples.map(item => predict(model, item.features, trainingScale));
        const baselinePredictions = [];
        for (let index = split; index < values.length; index++) baselinePredictions.push(movingAverage(values.slice(0, index), 4));
        const mlMetrics = metrics(actual, mlPredictions);
        const baselineMetrics = metrics(actual, baselinePredictions);
        const useML = mlMetrics.wape !== null && baselineMetrics.wape !== null && mlMetrics.wape < baselineMetrics.wape;
        selectedMethod = useML ? "RIDGE_REGRESSION" : "MOVING_AVERAGE";
        selectedModel = useML ? fitRidge(makeSamples(values, values.length, Math.max(mean(values), 1))) : null;
        confidence = "VALIDATED";
        accuracy = { ridgeRegression: mlMetrics, movingAverage: baselineMetrics, selectedMethod };
        baseline = { name: "4-week moving average", available: true, validation: baselineMetrics };
        modelDetails = {
            name: "Ridge Regression", trained: true, trainingSamples: trainSamples.length,
            validationSamples: validationSamples.length, selected: useML,
            selectionReason: useML ? "Lower chronological holdout WAPE than the moving-average baseline." : "Moving-average baseline performed at least as well on the chronological holdout."
        };
        weeklyPrediction = rolling => selectedModel
            ? predict(selectedModel, featuresAt(rolling, rolling.length, Math.max(mean(values), 1), values.length), Math.max(mean(values), 1))
            : movingAverage(rolling, 4);
    } else if (values.length >= MIN_STATISTICAL_WEEKS) {
        selectedMethod = "WEIGHTED_MOVING_AVERAGE";
        confidence = "MEDIUM";
        modelDetails = { name: "Ridge Regression", trained: false, reason: "Statistical fallback used because fewer than 25 usable weeks are available; no ML accuracy is claimed." };
        baseline = { name: "4-week weighted moving average", available: true };
        weeklyPrediction = rolling => weightedMovingAverage(rolling, 4);
    } else {
        selectedMethod = "RECENT_AVERAGE";
        confidence = "LOW";
        modelDetails = { name: "Ridge Regression", trained: false, reason: "Basic recent-sales estimate used because only 3–7 usable weeks are available; no ML accuracy is claimed." };
        baseline = { name: "3-week recent average", available: true };
        weeklyPrediction = rolling => movingAverage(rolling, 3);
    }

    const forecastWeeks = Math.ceil(horizon / 7);
    const rolling = values.slice();
    const weeklyForecasts = [];
    for (let step = 0; step < forecastWeeks; step++) {
        const next = weeklyPrediction(rolling);
        const safeNext = Number(Math.max(0, Number.isFinite(next) ? next : 0).toFixed(2));
        weeklyForecasts.push(safeNext);
        rolling.push(safeNext);
    }
    const fullWeeks = Math.floor(horizon / 7);
    const remainingDays = horizon % 7;
    const totalForecast = weeklyForecasts.slice(0, fullWeeks).reduce((sum, value) => sum + value, 0)
        + (remainingDays ? weeklyForecasts[fullWeeks] * remainingDays / 7 : 0);
    const recommendedQuantity = currentStock === null
        ? null
        : Math.max(0, Math.ceil(totalForecast + reorderLevel - currentStock));

    return {
        productId: product.productId, productName: product.productName,
        status: "FORECAST_READY", forecast: Number(totalForecast.toFixed(2)),
        weeklyForecast: weeklyForecasts, observedSalesWeeks,
        selectedMethod, confidence,
        model: modelDetails, baseline, accuracy,
        inventory: { currentStock, reorderLevel, incomingStock: null, incomingStockKnown: false },
        recommendation: recommendedQuantity === null ? null : {
            suggestedPurchaseQuantity: recommendedQuantity,
            targetStock: Number((totalForecast + reorderLevel).toFixed(2)),
            explanation: "Forecast demand + existing reorder level − current stock. Incoming purchase orders and supplier lead times are not recorded in this calculation."
        },
        dataQuality: product.dataQuality,
        demoHistory
    };
}

function forecastProducts(products, horizon = 30) {
    if (![7, 15, 30, 60].includes(horizon)) throw new Error("Forecast horizon must be 7, 15, 30 or 60 days.");
    return {
        horizonDays: horizon,
        method: "Hybrid per-product forecasting: Ridge Regression with chronological holdout validation for 25+ weeks, weighted moving average for 8–24 weeks, recent average for 3–7 weeks.",
        limitations: [
            "Weekly totals sum recorded invoice quantities and isolated, explicitly labelled procurement demo fixtures. Weeks with no recorded sales are not filled with zero.",
            "A missing, partial or invalid week resets the series. Only the latest uninterrupted run is used, and the latest full week must contain recorded sales.",
            "ML validation metrics are shown only when Ridge Regression and its moving-average baseline are tested on a chronological holdout.",
            "Statistical fallbacks are estimates and do not have fabricated ML accuracy metrics.",
            "The current dataset does not record stockout days, supplier lead times or incoming purchase orders.",
            "The forecast is an estimate, not a purchase order. Review recommendations before buying."
        ],
        products: products.map(product => forecastOneProduct(product, horizon))
    };
}
module.exports = { forecastProducts, forecastOneProduct, fitRidge, metrics, buildWeeklySeries, weightedMovingAverage, MIN_TRAINING_WEEKS, MIN_STATISTICAL_WEEKS, MIN_SIMPLE_WEEKS };
