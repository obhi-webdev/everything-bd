import "dotenv/config";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";

import { Product } from "../src/modules/products/product.model.js";
import { Order } from "../src/modules/orders/order.model.js";

import {
  InventoryReconciliation
} from "../src/modules/products/inventoryReconciliation.model.js";

import {
  adminUpdateProduct
} from "../src/modules/products/product.admin.controller.js";

import {
  createOrder
} from "../src/modules/orders/order.controller.js";

import {
  updateAdminOrderStatus
} from "../src/modules/orders/order.admin.controller.js";

import {
  listInventoryReconciliations,
  resolveInventoryReconciliation
} from "../src/modules/products/inventoryReconciliation.controller.js";

const DB = "everythingbd_size_variation_test";
const uri = process.env.MONGODB_URI;
const tag = crypto.randomUUID();

const productIds = [];
const requestIds = [];

const adminId = new mongoose.Types.ObjectId();

let passed = 0;

function pass(name) {
  passed++;
  console.log("PASS:", name);
}

async function invoke(handler, req) {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    set() { return this; },
    json(body) {
      this.body = body;
      return this;
    }
  };

  let forwarded;

  await handler(req, res, error => {
    forwarded = error;
  });

  if (forwarded) throw forwarded;

  return res;
}

function expect(res, status) {
  assert.equal(
    res.statusCode,
    status,
    JSON.stringify(res.body)
  );
}

async function edit(product, body) {
  return invoke(adminUpdateProduct, {
    params: { id: String(product._id) },
    body,
    get(header) {
      return header.toLowerCase() === "if-match"
        ? String(product.__v)
        : undefined;
    }
  });
}

async function checkout(product, size, quantity) {
  const requestId = crypto.randomUUID();
  requestIds.push(requestId);

  const res = await invoke(createOrder, {
    body: {
      requestId,
      customer: {
        name: "Migration Test Customer",
        phone: "01712345678"
      },
      shippingAddress: {
        district: "Mymensingh",
        area: "Sadar",
        address: "Temporary migration test address",
        deliveryZone: "outside_mymensingh"
      },
      items: [{
        productId: String(product._id),
        ...(size ? { size } : {}),
        quantity
      }],
      paymentMethod: "cod"
    }
  });

  expect(res, 201);

  return Order.findOne({ requestId });
}

async function cancel(order) {
  return invoke(updateAdminOrderStatus, {
    params: { id: String(order._id) },
    body: { status: "cancelled" }
  });
}

async function resolve(record, version, allocations) {
  return invoke(resolveInventoryReconciliation, {
    params: { id: String(record._id) },
    user: { id: String(adminId), role: "admin" },
    body: { version, allocations }
  });
}

async function main() {
  assert.ok(uri, "MONGODB_URI missing");

  const configuredDb = new URL(uri).pathname
    .replace(/^\//, "").split("?")[0];

  assert.notEqual(
    configuredDb.toLowerCase(),
    DB.toLowerCase()
  );

  process.env.DELIVERY_INSIDE_MYMENSINGH = "80";
  process.env.DELIVERY_OUTSIDE_MYMENSINGH = "130";

  await mongoose.connect(uri, {
    dbName: DB,
    serverSelectionTimeoutMS: 10000
  });

  assert.equal(mongoose.connection.name, DB);
  pass("Isolated test database");

  await Product.init();
  await Order.init();

  try {
    await InventoryReconciliation.createCollection();
  } catch (error) {
    if (error.code !== 48) throw error;
  }

  await InventoryReconciliation.createIndexes();

  const indexes =
    await InventoryReconciliation.collection.indexes();

  assert.ok(indexes.some(index =>
    index.unique === true &&
    index.key.order === 1 &&
    index.key.orderItemIndex === 1
  ));

  pass("Actual unique reconciliation index verified");

  let product = await Product.create({
    name: "Temporary Migration Test Hoodie",
    slug: `migration-${tag}`,
    sku: `MIGRATION-${tag}`,
    category: "Kids Clothing",
    price: 450,
    compareAtPrice: 650,
    stock: 20,
    hasSizeVariants: true,
    sizeVariants: [
      { size: "4-6-8-10-12", stock: 20 }
    ],
    status: "active"
  });

  productIds.push(product._id);

  const oldOrder = await checkout(
    product, "4-6-8-10-12", 2
  );

  assert.equal(
    oldOrder.items[0].inventoryConfigVersion, 0
  );

  product = await Product.findById(product._id);

  assert.equal(product.stock, 18);

  pass("Historical checkout snapshot preserved");

  expect(await edit(product, {
    stock: 18,
    hasSizeVariants: true,
    sizeVariants: [
      { size: "4", stock: 4 },
      { size: "6", stock: 4 },
      { size: "8", stock: 4 },
      { size: "10", stock: 3 },
      { size: "12", stock: 3 }
    ]
  }), 200);

  product = await Product.findById(product._id);

  assert.equal(product.inventoryConfigVersion, 1);
  assert.equal(product.sizeVariants.length, 5);
  assert.equal(product.stock, 18);

  pass("Historical combined size split successfully");

  expect(await cancel(oldOrder), 200);

  product = await Product.findById(product._id);

  assert.equal(product.stock, 18);

  const historical = await Order.findById(oldOrder._id);

  assert.equal(historical.orderStatus, "cancelled");
  assert.equal(
    historical.items[0].size,
    "4-6-8-10-12"
  );

  const record = await InventoryReconciliation.findOne({
    order: oldOrder._id
  });

  assert.ok(record);
  assert.equal(record.quantity, 2);
  assert.equal(record.status, "pending");

  pass("Old order cancellation safely reconciled");

  expect(await cancel(oldOrder), 409);

  assert.equal(
    await InventoryReconciliation.countDocuments({
      order: oldOrder._id
    }),
    1
  );

  pass("Duplicate cancellation prevented");

  const list = await invoke(
    listInventoryReconciliations,
    {
      query: {
        product: String(product._id),
        status: "pending"
      }
    }
  );

  expect(list, 200);
  assert.equal(list.body.pagination.total, 1);

  pass("Pending reconciliation list works");

  expect(await resolve(
    record, product.__v,
    [{ size: "4", quantity: 1 }]
  ), 400);

  expect(await resolve(
    record, product.__v,
    [{ size: "INVALID", quantity: 2 }]
  ), 400);

  expect(await resolve(
    record, product.__v - 1,
    [{ size: "4", quantity: 2 }]
  ), 409);

  pass("Invalid and stale allocations rejected");

  expect(await resolve(
    record, product.__v,
    [
      { size: "4", quantity: 1 },
      { size: "6", quantity: 1 }
    ]
  ), 200);

  product = await Product.findById(product._id);

  assert.equal(product.stock, 20);
  assert.equal(product.sizeVariants[0].stock, 5);
  assert.equal(product.sizeVariants[1].stock, 5);

  const resolved = await InventoryReconciliation
    .findById(record._id);

  assert.equal(resolved.status, "resolved");
  assert.equal(String(resolved.resolvedBy), String(adminId));

  pass("Manual stock allocation and audit verified");

  expect(await resolve(
    record, product.__v,
    [{ size: "4", quantity: 2 }]
  ), 409);

  assert.equal(
    (await Product.findById(product._id)).stock,
    20
  );

  pass("Duplicate stock allocation prevented");

  const newOrder = await checkout(product, "4", 1);

  assert.equal(
    newOrder.items[0].inventoryConfigVersion, 1
  );

  expect(await cancel(newOrder), 200);

  product = await Product.findById(product._id);

  assert.equal(product.stock, 20);

  assert.equal(
    await InventoryReconciliation.countDocuments({
      order: newOrder._id
    }),
    0
  );

  pass("New order automatic stock restoration works");

  const modeOrder = await checkout(product, "6", 1);

  product = await Product.findById(product._id);

  expect(await edit(product, {
    hasSizeVariants: false,
    sizeVariants: [],
    stock: product.stock
  }), 200);

  product = await Product.findById(product._id);

  assert.equal(product.inventoryConfigVersion, 2);

  expect(await cancel(modeOrder), 200);

  const modeRecord = await InventoryReconciliation.findOne({
    order: modeOrder._id
  });

  assert.equal(modeRecord.reason, "size_mode_changed");

  product = await Product.findById(product._id);

  expect(await resolve(
    modeRecord, product.__v,
    [{ size: "", quantity: 1 }]
  ), 200);

  product = await Product.findById(product._id);

  assert.equal(product.stock, 20);
  assert.equal(product.hasSizeVariants, false);

  pass("Size mode migration and regular stock recovery");

  console.log(`ALL ${passed} MIGRATION TEST GROUPS PASSED`);
}

try {
  await main();
} finally {
  try {
    if (mongoose.connection.name === DB) {

      if (productIds.length) {
        await InventoryReconciliation.deleteMany({
          product: { $in: productIds }
        });
      }

      if (requestIds.length) {
        await Order.deleteMany({
          requestId: { $in: requestIds }
        });
      }

      if (productIds.length) {
        await Product.deleteMany({
          _id: { $in: productIds }
        });
      }

      console.log("Temporary migration records cleaned up");
    }
  } finally {
    await mongoose.disconnect();
  }
}
