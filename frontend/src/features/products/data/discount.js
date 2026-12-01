export function getDiscountPercent(price, originalPrice) {
  if (
    price == null ||
    originalPrice == null ||
    price === "" ||
    originalPrice === ""
  ) return 0;

  const current = Number(price);
  const original = Number(originalPrice);

  if (
    !Number.isFinite(current) ||
    !Number.isFinite(original) ||
    current < 0 ||
    original <= current
  ) return 0;

  return Math.floor(
    ((original - current) / original) * 100 + 1e-9
  );
}
