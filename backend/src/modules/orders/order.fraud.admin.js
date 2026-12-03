import mongoose from "mongoose";
import { Order } from "./order.model.js";

const levels = [
  "unassessed",
  "low",
  "medium",
  "high",
  "critical"
];

export async function listFraudOrders(req, res, next) {

  try {

    const level = String(req.query.level || "");

    const page = Math.min(
      10000,
      Math.max(
        1,
        parseInt(req.query.page, 10) || 1
      )
    );

    const limit = 20;

    const filter = {
      archivedAt: null
    };

    if (level) {

      if (!levels.includes(level)) {
        return res.status(400).json({
          success: false,
          message: "Invalid fraud level"
        });
      }

      if (level === "unassessed") {

        filter.$or = [
          { "fraud.level": "unassessed" },
          { "fraud.level": { $exists: false } }
        ];

      } else {

        filter["fraud.level"] = level;

      }

    }

    const [orders, total, statistics, awaitingReview] =
      await Promise.all([

        Order.find(filter)
          .select(
            "orderNumber customer.name customer.phone " +
            "orderStatus total createdAt fraud"
          )
          .sort({
            "fraud.score": -1,
            createdAt: -1
          })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),

        Order.countDocuments(filter),

        Order.aggregate([
          {
            $match: {
              archivedAt: null
            }
          },
          {
            $group: {
              _id: {
                $ifNull: [
                  "$fraud.level",
                  "unassessed"
                ]
              },
              count: { $sum: 1 }
            }
          }
        ]),

        Order.countDocuments({
          archivedAt: null,
          "fraud.reviewStatus": "pending",
          orderStatus: {
            $in: [
              "pending",
              "confirmed",
              "processing"
            ]
          }
        })

      ]);

    const counts = Object.fromEntries(
      levels.map(value => [value, 0])
    );

    for (const item of statistics) {

      if (levels.includes(item._id)) {
        counts[item._id] = item.count;
      }

    }

    res.set("Cache-Control", "no-store");

    return res.json({
      success: true,
      data: orders,
      statistics: {
        ...counts,
        awaitingReview,
        assessed:
          counts.low +
          counts.medium +
          counts.high +
          counts.critical
      },
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(
          1,
          Math.ceil(total / limit)
        )
      }
    });

  } catch (error) {

    next(error);

  }

}


export async function reviewFraudOrder(req, res, next) {

  try {

    const { id } = req.params;

    const decision = req.body?.decision;

    const note = typeof req.body?.note === "string"
      ? req.body.note.trim()
      : "";

    if (
      !mongoose.isValidObjectId(id) ||
      !["approved", "rejected"].includes(decision) ||
      note.length < 3 ||
      note.length > 500
    ) {

      return res.status(400).json({
        success: false,
        message: "Invalid review information"
      });

    }

    const reviewer =
      req.user?._id ||
      req.user?.id ||
      req.user?.userId ||
      req.user?.sub ||
      req.admin?._id ||
      req.admin?.id;

    if (!reviewer) {

      return res.status(403).json({
        success: false,
        message: "Authenticated reviewer identity unavailable"
      });

    }

    const order = await Order.findOneAndUpdate(

      {
        _id: id,
        archivedAt: null,
        orderStatus: {
          $in: [
            "pending",
            "confirmed",
            "processing"
          ]
        },
        "fraud.version": { $gte: 1 },
        "fraud.reviewStatus": "pending"
      },

      {
        $set: {
          "fraud.reviewStatus": decision,
          "fraud.reviewedAt": new Date(),
          "fraud.reviewedBy": String(reviewer),
          "fraud.reviewNote": note
        }
      },

      {
        returnDocument: "after",
        runValidators: true
      }

    ).select(
      "orderNumber customer.name customer.phone " +
      "orderStatus total createdAt fraud"
    );

    if (!order) {

      return res.status(409).json({
        success: false,
        message: "Order is not awaiting an eligible fraud review"
      });

    }

    res.set("Cache-Control", "no-store");

    return res.json({
      success: true,
      message: decision === "approved"
        ? "Fraud review approved"
        : "Fraud review rejected. Cancel the order from Orders.",
      data: order
    });

  } catch (error) {

    next(error);

  }

}


export async function enforceFraudReview(req, res, next) {

  try {

    const status = req.body?.status ||
      req.body?.orderStatus;

    if (
      !["confirmed", "processing", "shipped"]
        .includes(status)
    ) {
      return next();
    }

    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return next();
    }

    const order = await Order.findById(id)
      .select("fraud")
      .lean();

    if (

      order?.fraud?.requiresReview === true &&

      order.fraud.reviewStatus !== "approved"

    ) {

      return res.status(409).json({
        success: false,
        message:
          "Fraud review approval is required before processing this order."
      });

    }

    next();

  } catch (error) {

    next(error);

  }

}
