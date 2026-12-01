import mongoose from "mongoose";

const inventoryReconciliationSchema = new mongoose.Schema({

  product: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Product",
    required: true,
    index: true
  },

  order: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Order",
    required: true
  },

  orderItemIndex: {
    type: Number,
    required: true,
    min: 0,
    validate: Number.isSafeInteger
  },

  sku: {
    type: String,
    required: true
  },

  originalSize: {
    type: String,
    default: ""
  },

  quantity: {
    type: Number,
    required: true,
    min: 1,
    validate: Number.isSafeInteger
  },

  reason: {
    type: String,
    enum: [
      "size_removed",
      "size_mode_changed",
      "size_configuration_changed"
    ],
    required: true
  },

  status: {
    type: String,
    enum: ["pending", "resolved"],
    default: "pending",
    index: true
  },

  resolvedAt: {
    type: Date,
    default: null
  },

  resolvedBy: {
    type: mongoose.Schema.Types.ObjectId,
    default: null
  },

  allocations: [{
    _id: false,
    size: {
      type: String,
      default: ""
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger
    }
  }]

}, {
  timestamps: true
});

inventoryReconciliationSchema.index(
  { order: 1, orderItemIndex: 1 },
  { unique: true }
);

inventoryReconciliationSchema.index({
  product: 1,
  status: 1
});

export const InventoryReconciliation =
  mongoose.models.InventoryReconciliation ||
  mongoose.model(
    "InventoryReconciliation",
    inventoryReconciliationSchema
  );
