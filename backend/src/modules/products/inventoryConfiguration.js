export function hasInventoryConfigurationChange(
  product,
  patch
) {
  const currentMode = Boolean(product.hasSizeVariants);

  const nextMode = Object.hasOwn(
    patch, "hasSizeVariants"
  )
    ? Boolean(patch.hasSizeVariants)
    : currentMode;

  if (currentMode !== nextMode) {
    return true;
  }

  if (!Object.hasOwn(patch, "sizeVariants")) {
    return false;
  }

  const currentLabels = (product.sizeVariants || [])
    .map(item => String(item.size).trim());

  const nextLabels = new Set(
    (patch.sizeVariants || [])
      .map(item => String(item.size).trim())
  );

  return currentLabels.some(
    label => !nextLabels.has(label)
  );
}

export function getInventoryConfigVersion(value) {
  const version = value ?? 0;

  if (
    !Number.isSafeInteger(version) ||
    version < 0
  ) {
    throw new Error(
      "Invalid inventory configuration version"
    );
  }

  return version;
}
