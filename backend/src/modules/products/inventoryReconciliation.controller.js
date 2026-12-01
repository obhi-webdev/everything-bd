import mongoose from "mongoose";
import { z } from "zod";

import { Product } from "./product.model.js";

import {
  InventoryReconciliation
} from "./inventoryReconciliation.model.js";

import {
  validateProductInventory
} from "./product.inventory.js";

const allocationSchema = z.object({
  version: z.number().int().nonnegative(),

  allocations: z.array(
    z.object({
      size: z.string().trim().max(30),
      quantity: z.number().int().positive()
    }).strict()
  ).min(1).max(30)

}).strict();

function reject(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function handleError(res, error) {
  if (error.statusCode) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message
    });
  }

  if (
    error.code === 112 ||
    error.hasErrorLabel?.("TransientTransactionError")
  ) {
    return res.status(409).json({
      success: false,
      message: "Inventory changed. Refresh and retry."
    });
  }

  console.error("Inventory reconciliation:", error.message);

  return res.status(500).json({
    success: false,
    message: "Inventory reconciliation failed"
  });
}

export async function listInventoryReconciliations(req, res) {
  try {
    const status = req.query.status || "pending";

    if (!["pending", "resolved"].includes(status)) {
      throw reject(400, "Invalid reconciliation status");
    }

    const page = Math.max(
      1,
      Math.min(
        100000,
        Math.trunc(Number(req.query.page) || 1)
      )
    );

    const limit = 50;

    const filter = { status };

    if (req.query.product) {
      if (!mongoose.isObjectIdOrHexString(req.query.product)) {
        throw reject(400, "Invalid product ID");
      }

      filter.product = req.query.product;
    }

    const [records, total] = await Promise.all([
      InventoryReconciliation.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate(
          "product",
          "name sku stock hasSizeVariants sizeVariants __v"
        )
        .populate("order", "orderNumber orderStatus")
        .lean(),

      InventoryReconciliation.countDocuments(filter)
    ]);

    res.set("Cache-Control", "no-store");

    return res.json({
      success: true,
      data: records,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });

  } catch (error) {
    return handleError(res, error);
  }
}

export async function resolveInventoryReconciliation(req, res) {
  try {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) {
      throw reject(400, "Invalid reconciliation ID");
    }

    const parsed = allocationSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid stock allocation",
        errors: parsed.error.flatten()
      });
    }

    const { allocations, version } = parsed.data;

    const labels = allocations.map(item => item.size);

    if (new Set(labels).size !== labels.length) {
      throw reject(400, "Duplicate allocation sizes");
    }

    if (
      !Number.isSafeInteger(version) ||
      allocations.some(
        item => !Number.isSafeInteger(item.quantity)
      )
    ) {
      throw reject(400, "Invalid allocation quantity or version");
    }

    const allocatedTotal = allocations.reduce(
      (sum, item) => sum + item.quantity,
      0
    );

    if (!Number.isSafeInteger(allocatedTotal)) {
      throw reject(400, "Invalid total allocation");
    }

    const result = await mongoose.connection.transaction(
      async session => {

        const record = await InventoryReconciliation
          .findById(req.params.id)
          .session(session);

        if (!record) {
          throw reject(404, "Reconciliation record not found");
        }

        if (record.status !== "pending") {
          throw reject(409, "Stock already reconciled");
        }

        if (allocatedTotal !== record.quantity) {
          throw reject(
            400,
            "Allocated stock must equal pending quantity"
          );
        }

        const product = await Product.findById(
          record.product
        ).session(session);

        if (!product) {
          throw reject(404, "Product not found");
        }

        if (product.__v !== version) {
          throw reject(
            409,
            "Product changed. Refresh before allocating stock."
          );
        }

        const nextProduct = product.toObject();

        if (product.hasSizeVariants) {
          for (const allocation of allocations) {

            const variant = nextProduct.sizeVariants.find(
              item => item.size === allocation.size
            );

            if (!variant) {
              throw reject(
                400,
                "Allocation size does not exist: " +
                  allocation.size
              );
            }

            variant.stock += allocation.quantity;
          }
        } else {
          if (
            allocations.length !== 1 ||
            allocations[0].size !== ""
          ) {
            throw reject(
              400,
              "Regular products require a single stock allocation"
            );
          }
        }

        nextProduct.stock += allocatedTotal;

        const inventoryError =
          validateProductInventory(nextProduct);

        if (inventoryError) {
          throw reject(400, inventoryError);
        }

        const updatedProduct = await Product.findOneAndUpdate(
          {
            _id: product._id,
            __v: version
          },
          {
            $set: {
              stock: nextProduct.stock,
              sizeVariants: nextProduct.sizeVariants
            },
            $inc: { __v: 1 }
          },
          {
            session,
            runValidators: true,
            returnDocument: "after"
          }
        );

        if (!updatedProduct) {
          throw reject(409, "Inventory changed. Refresh and retry.");
        }

        const resolved = await InventoryReconciliation
          .findOneAndUpdate(
            {
              _id: record._id,
              status: "pending"
            },
            {
              $set: {
                status: "resolved",
                resolvedAt: new Date(),
                resolvedBy: req.user.id,
                allocations
              }
            },
            {
              session,
              runValidators: true,
              returnDocument: "after"
            }
          );

        if (!resolved) {
          throw reject(409, "Stock already reconciled");
        }

        return {
          reconciliation: resolved,
          product: updatedProduct
        };
      }
    );

    res.set("Cache-Control", "no-store");

    return res.json({
      success: true,
      message: "Stock reconciled successfully",
      data: result
    });

  } catch (error) {
    return handleError(res, error);
  }
}
