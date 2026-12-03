const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

function normalize(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function itemSignature(items = []) {
  return items.map(item => [
    String(item.productId || item.product).toLowerCase(),
    normalize(item.size),
    Number(item.quantity)
  ].join(":")).sort().join("|");
}

function addressSignature(address = {}) {
  return [
    address.district,
    address.area,
    address.address
  ].map(normalize).join("|");
}

export function calculateFraudRisk(
  input,
  history = [],
  now = new Date()
) {

  const reasons = [];
  let score = 0;

  function add(code, points, description) {

    score += points;

    reasons.push({
      code,
      points,
      description
    });

  }

  const nowMs = now.getTime();

  const records = history.filter(order => {
    const time = new Date(order.createdAt).getTime();

    return Number.isFinite(time) &&
      time <= nowMs &&
      nowMs - time <= 90 * DAY;
  });

  const recent = minutes => records.filter(order =>
    nowMs - new Date(order.createdAt).getTime()
      <= minutes * MINUTE
  );

  const last10Minutes = recent(10);
  const last30Minutes = recent(30);
  const last24Hours = recent(24 * 60);

  const delivered = records.filter(
    order => order.orderStatus === "delivered"
  ).length;

  const failed = records.filter(order =>
    ["cancelled", "returned"].includes(order.orderStatus)
  ).length;

  const completed = delivered + failed;

  const failureRate = completed
    ? failed / completed
    : 0;

  if (last10Minutes.length >= 3) {

    add(
      "rapid_orders",
      35,
      "Multiple recent orders from this phone number"
    );

  }

  if (last24Hours.length >= 5) {

    add(
      "daily_order_frequency",
      20,
      "High order frequency within 24 hours"
    );

  }

  if (failed >= 3 && failureRate >= 0.5) {

    add(
      "previous_order_failures",
      30,
      "Elevated cancelled or returned order history"
    );

  }

  const duplicate = last30Minutes.some(order =>

    !["cancelled", "returned"].includes(
      order.orderStatus
    ) &&

    itemSignature(order.items) ===
      itemSignature(input.items) &&

    addressSignature(order.shippingAddress) ===
      addressSignature(input.shippingAddress)

  );

  if (duplicate) {

    add(
      "similar_recent_order",
      35,
      "Similar recent order requires verification"
    );

  }

  if (delivered >= 3) {

    add(
      "successful_delivery_history",
      -15,
      "Established successful delivery history"
    );

  }

  score = Math.max(0, Math.min(100, score));

  const level =
    score >= 80 ? "critical" :
    score >= 60 ? "high" :
    score >= 30 ? "medium" :
    "low";

  return {
    version: 1,
    score,
    level,
    reasons,
    requiresReview: score >= 60,

    reviewStatus: score >= 60
      ? "pending"
      : "not_required",

    evaluatedAt: now,

    history: {
      totalOrders: records.length,
      deliveredOrders: delivered,
      failedOrders: failed,
      recentOrders: last24Hours.length,
      failureRate: Math.round(failureRate * 100)
    }
  };

}
