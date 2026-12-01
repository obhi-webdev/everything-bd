// Preserve inventory compatibility with historical orders.
// Stock changes and additive size changes are safe.

export function getProtectedConfigurationChange(product, patch) {
  const currentMode = Boolean(product.hasSizeVariants);

  const nextMode = Object.hasOwn(patch, "hasSizeVariants")
    ? Boolean(patch.hasSizeVariants)
    : currentMode;

  if (currentMode !== nextMode) {
    return "This product has order history. Keep its existing size mode. You can update stock, price and other product information.";
  }

  if (!Object.hasOwn(patch, "sizeVariants")) {
    return null;
  }

  const currentLabels = (product.sizeVariants || [])
    .map(item => String(item.size).trim());

  const nextLabels = new Set(
    (patch.sizeVariants || [])
      .map(item => String(item.size).trim())
  );

  const removedLabels = currentLabels.filter(
    label => !nextLabels.has(label)
  );

  if (removedLabels.length > 0) {
    return `Existing order sizes cannot be removed or renamed: ${removedLabels.join(", ")}. Set their stock to 0 instead.`;
  }

  return null;
}
