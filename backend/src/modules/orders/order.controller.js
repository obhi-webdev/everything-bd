const legacyDeliveryKeys = {
  DELIVERY_INSIDE_MYMENSINGH: "DELIVERY_INSIDE_DHAKA",
  DELIVERY_OUTSIDE_MYMENSINGH: "DELIVERY_OUTSIDE_DHAKA"
};

import {
  getValidCoupon,
  calculateDiscount,
  redeemCoupon
} from "../coupons/coupon.logic.js";
import { sendMetaPurchase } from "../marketing/metaCapi.js";
import crypto from "node:crypto";
import mongoose from "mongoose";
import { Product } from "../products/product.model.js";
import { Order } from "./order.model.js";
import { OrderBlacklist } from "./order.blacklist.model.js";
import { calculateFraudRisk } from "./order.fraud.js";
import { canTrackPurchase } from "./order.fraud.policy.js";
import { createOrderSchema } from "./order.validation.js";

const money = n => Math.round((n + Number.EPSILON) * 100) / 100;

class CheckoutError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function deliveryCharge(zone) {
  const key = zone === "inside_mymensingh"
    ? "DELIVERY_INSIDE_MYMENSINGH"
    : "DELIVERY_OUTSIDE_MYMENSINGH";

  const raw = (process.env[key] ?? process.env[legacyDeliveryKeys[key]]);

  if (raw === undefined || raw.trim() === "") {
    return null;
  }

  const rate = Number(raw);

  return Number.isFinite(rate) && rate >= 0
    ? money(rate)
    : null;
}

export async function createOrder(req, res) {
  const validated = createOrderSchema.safeParse(req.body);

  if (!validated.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid checkout information",
      errors: validated.error.flatten()
    });
  }

  const input = validated.data;

  // Checkout stays closed until both rates are configured.
  const inside = deliveryCharge("inside_mymensingh");
  const outside = deliveryCharge("outside_mymensingh");

  if (inside === null || outside === null) {
    return res.status(503).json({
      success: false,
      message: "Checkout unavailable: delivery rates pending"
    });
  }

  const rate = deliveryCharge(
    input.shippingAddress.deliveryZone
  );

  const district = input.shippingAddress.district
    .trim().toLowerCase();

  if (
    input.shippingAddress.deliveryZone === "inside_mymensingh" &&
    district !== "mymensingh"
  ) {
    return res.status(400).json({
      success: false,
      message: "Inside Mymensingh delivery requires Mymensingh district"
    });
  }

  const itemKeys = input.items.map(item =>
    `${item.productId.toLowerCase()}::${item.size || ""}`
  );

  if (new Set(itemKeys).size !== itemKeys.length) {
    return res.status(400).json({
      success: false,
      message: "Duplicate product and size entries are not allowed"
    });
  }

  try {
    const existing = await Order.exists({
      requestId: input.requestId
    });

    if (existing) {
      return res.status(409).json({
        success: false,
        message: "This checkout request was already submitted"
      });
    }

    // Fraud history is evaluated server-side.
    // Never accept risk scores supplied by a client.
    const fraudNow = new Date();

    const fraudHistory = await Order.find({
      "customer.phone": input.customer.phone,
      createdAt: {
        $gte: new Date(
          fraudNow.getTime() - 90 * 24 * 60 * 60 * 1000
        )
      }
    })
      .select(
        "orderStatus createdAt items.product " +
        "items.size items.quantity shippingAddress"
      )
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    const fraud = calculateFraudRisk(
      input,
      fraudHistory,
      fraudNow
    );

    let order;

    await mongoose.connection.transaction(async session => {

      const phones = [
        input.customer.phone,
        input.customer.alternatePhone
      ].filter(Boolean);

      const blocked = await OrderBlacklist.exists({
        phone: { $in: phones },
        active: true
      }).session(session);

      if (blocked) {
        throw new CheckoutError(
          403,
          "Unable to process this order. Please contact customer support."
        );
      }

      const items = [];
      let subtotal = 0;

      for (const requested of input.items) {
        const requestedSize = requested.size || "";

        const stockFilter = {
          _id: requested.productId,
          status: "active",
          stock: { $gte: requested.quantity }
        };

        const stockUpdate = {
          $inc: {
            stock: -requested.quantity,
            __v: 1
          }
        };

        if (requestedSize) {
          stockFilter.hasSizeVariants = true;
          stockFilter.sizeVariants = {
            $elemMatch: {
              size: requestedSize,
              stock: { $gte: requested.quantity }
            }
          };

          stockUpdate.$inc["sizeVariants.$.stock"] =
            -requested.quantity;
        } else {
          stockFilter.hasSizeVariants = { $ne: true };
        }

        const product = await Product.findOneAndUpdate(
          stockFilter,
          stockUpdate,
          { returnDocument: "before", session }
        );

        if (!product) {
          throw new CheckoutError(
            409,
            "Product unavailable or insufficient stock"
          );
        }

        if (
          !Number.isFinite(product.price) ||
          product.price < 0
        ) {
          throw new CheckoutError(
            409,
            "Invalid product price"
          );
        }

        const itemTotal = money(
          product.price * requested.quantity
        );

        subtotal = money(subtotal + itemTotal);

        items.push({
          product: product._id,
          sku: product.sku,
          name: product.name,
          size: requestedSize,
          inventoryConfigVersion:
            product.inventoryConfigVersion ?? 0,
          image: product.images?.[0]?.url || "",
          price: product.price,
          quantity: requested.quantity,
          subtotal: itemTotal
        });
      }

      let coupon = null;
      let discount = 0;

      if (input.couponCode) {
        try {
          coupon = await getValidCoupon(
            input.couponCode, subtotal, session
          );
          discount = calculateDiscount(coupon, subtotal);
        } catch (error) {
          throw new CheckoutError(400, error.message);
        }
      }

      const orderNumber =
        "EBD-" + crypto.randomUUID()
          .replaceAll("-", "")
          .slice(0, 16)
          .toUpperCase();

      const created = await Order.create([{
        requestId: input.requestId,
        orderNumber,
        customer: input.customer,
        shippingAddress: input.shippingAddress,
        items,
        subtotal,
        deliveryCharge: rate,
        couponCode: coupon?.code || "",
        discount,
        total: money(subtotal + rate - discount),
        paymentMethod: "cod",
        paymentStatus: "unpaid",
        orderStatus: "pending",
        fraud,
        customerNote: input.customerNote
      }], { session });

      if (coupon) {
        try {
          await redeemCoupon(coupon, session);
        } catch (error) {
          throw new CheckoutError(409, error.message);
        }
      }

      order = created[0];
    });

    res.set("Cache-Control", "no-store");

    // Fraudulent or unreviewed high-risk orders
    // must not contaminate purchase conversion data.
    const purchaseTrackingAllowed = canTrackPurchase(
      order.fraud
    );

    // Never send real Meta events from isolated test databases.
    if (
      purchaseTrackingAllowed &&
      input.marketingConsent === true &&
      !/(?:^|[_-])test(?:[_-]|$)/i.test(
        mongoose.connection.name || ""
      ) &&
      process.env.NODE_ENV !== "test"
    ) {
      try {
        await sendMetaPurchase(
          order,
          req,
          input.marketingAttribution
        );
      } catch (metaError) {
        console.error(
          "Meta Purchase tracking failed:",
          metaError.message
        );
      }
    }

    return res.status(201).json({
      success: true,
      message: "Order placed successfully",
      data: {
        orderNumber: order.orderNumber,
        total: order.total,
        orderStatus: order.orderStatus,
        purchaseTrackingAllowed,
        tracking: {
          content_type: "product",
          content_ids: order.items.map(
            item => String(item.product)
          ),
          contents: order.items.map(item => ({
            id: String(item.product),
            quantity: Number(item.quantity),
            item_price: Number(item.price)
          })),
          num_items: order.items.reduce(
            (sum, item) => sum + Number(item.quantity), 0
          )
        }
      }
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Duplicate checkout request"
      });
    }

    if (error instanceof CheckoutError) {
      return res.status(error.status).json({
        success: false,
        message: error.message
      });
    }

    console.error("Order creation failed:", error.message);

    return res.status(500).json({
      success: false,
      message: "Order could not be created"
    });
  }
}
