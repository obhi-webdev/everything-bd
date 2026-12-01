import {
  getInventoryConfigVersion
} from "./inventoryConfiguration.js";

import { Product } from "./product.model.js";

import {
  InventoryReconciliation
} from "./inventoryReconciliation.model.js";

import {
  validateProductInventory
} from "./product.inventory.js";

function conflict(message) {
  const error = new Error(message);
  error.statusCode = 409;
  return error;
}

export function getRestorationDecision(product, item) {
  const size = String(item.size || "").trim();

  if (Boolean(size) !== Boolean(product.hasSizeVariants)) {
    return {
      action: "reconcile",
      reason: "size_mode_changed"
    };
  }

  if (
    size &&
    !(product.sizeVariants || []).some(
      variant => variant.size === size
    )
  ) {
    return {
      action: "reconcile",
      reason: "size_removed"
    };
  }

  const productVersion = getInventoryConfigVersion(
    product.inventoryConfigVersion
  );

  const orderVersion = getInventoryConfigVersion(
    item.inventoryConfigVersion
  );

  if (productVersion !== orderVersion) {
    return {
      action: "reconcile",
      reason: "size_configuration_changed"
    };
  }

  return {
    action: "restore",
    size
  };
}

export async function restoreCancelledOrderInventory(
  order,
  session
) {
  if (!session?.inTransaction()) {
    throw new Error("Inventory restoration requires a transaction");
  }

  for (const [index, item] of order.items.entries()) {
    const quantity = Number(item.quantity);

    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      throw conflict("Invalid order item quantity");
    }

    const product = await Product.findById(item.product)
      .session(session);

    if (!product) {
      throw conflict("Cannot restore inventory: product missing");
    }

    const decision = getRestorationDecision(product, item);

    if (decision.action === "reconcile") {
      const locked = await Product.updateOne(
        {
          _id: product._id,
          __v: product.__v
        },
        {
          $inc: { __v: 1 }
        },
        { session }
      );

      if (locked.matchedCount !== 1) {
        throw conflict(
          "Inventory changed. Retry order cancellation."
        );
      }

      await InventoryReconciliation.create([{
        product: product._id,
        order: order._id,
        orderItemIndex: index,
        sku: item.sku,
        originalSize: String(item.size || "").trim(),
        quantity,
        reason: decision.reason,
        status: "pending"
      }], { session });

      continue;
    }

    const nextProduct = product.toObject();

    nextProduct.stock += quantity;

    const filter = {
      _id: product._id,
      __v: product.__v
    };

    const increments = {
      stock: quantity,
      __v: 1
    };

    if (decision.size) {
      filter.hasSizeVariants = true;

      filter.sizeVariants = {
        $elemMatch: { size: decision.size }
      };

      const variant = nextProduct.sizeVariants.find(
        entry => entry.size === decision.size
      );

      variant.stock += quantity;

      increments["sizeVariants.$.stock"] = quantity;
    } else {
      filter.hasSizeVariants = { $ne: true };
    }

    const inventoryError = validateProductInventory(nextProduct);

    if (inventoryError) {
      throw conflict(inventoryError);
    }

    const result = await Product.updateOne(
      filter,
      { $inc: increments },
      { session, runValidators: true }
    );

    if (result.matchedCount !== 1) {
      throw conflict(
        "Inventory changed. Retry order cancellation."
      );
    }
  }
}
