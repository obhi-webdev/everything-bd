export function normalizeBDPhone(value) {

  const phone = String(value ?? "").trim();

  if (!/^(?:\+?88)?01[3-9]\d{8}$/.test(phone)) {
    return null;
  }

  return phone.replace(/^(?:\+?88)(?=01)/, "");

}

export function requiresFraudApproval(order, status) {

  const protectedStatuses = [
    "confirmed",
    "processing",
    "shipped"
  ];

  return (
    protectedStatuses.includes(status) &&
    (
      order?.fraud?.requiresReview === true ||
      order?.fraud?.reviewStatus === "rejected"
    ) &&
    order?.fraud?.reviewStatus !== "approved"
  );

}

export function canTrackPurchase(fraud) {

  if (
    !fraud ||
    !Number.isSafeInteger(Number(fraud.version)) ||
    Number(fraud.version) < 1
  ) {
    return false;
  }

  if (fraud.reviewStatus !== "not_required") {
    return false;
  }

  if (fraud.requiresReview !== false) {
    return false;
  }

  if (fraud.requiresReview === true) {
    return false;
  }

  if (["high", "critical"].includes(fraud.level)) {
    return false;
  }

  return ["low", "medium"].includes(fraud.level);

}
