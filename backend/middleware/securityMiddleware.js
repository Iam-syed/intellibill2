function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 300, keyGenerator = req => req.ip || req.socket?.remoteAddress || "unknown", message = "Too many requests. Please try again later." } = {}) {
  const buckets = new Map();
  let lastCleanup = 0;

  return function rateLimit(req, res, next) {
    const now = Date.now();
    if (now - lastCleanup > Math.min(windowMs, 60000)) {
      for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(key);
      }
      lastCleanup = now;
      if (buckets.size > 20000) {
        const excess = buckets.size - 20000;
        let removed = 0;
        for (const key of buckets.keys()) {
          buckets.delete(key);
          if (++removed >= excess) break;
        }
      }
    }

    const key = String(keyGenerator(req) || "unknown");
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    res.set("RateLimit-Limit", String(max));
    res.set("RateLimit-Remaining", String(Math.max(0, max - bucket.count)));
    res.set("RateLimit-Reset", String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > max) {
      res.set("Retry-After", String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))));
      return res.status(429).json({ success: false, message });
    }
    return next();
  };
}

function securityHeaders(_req, res, next) {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Cross-Origin-Resource-Policy": "same-site",
  });
  next();
}

function getAllowedOrigins(env = process.env) {
  const configured = [env.FRONTEND_URL, ...(env.FRONTEND_URLS || "").split(",")]
    .map(value => String(value || "").trim())
    .filter(Boolean);
  if (env.NODE_ENV !== "production") {
    configured.push("http://localhost:3000", "http://127.0.0.1:3000");
  }
  return new Set(configured);
}

module.exports = { createRateLimiter, securityHeaders, getAllowedOrigins };
