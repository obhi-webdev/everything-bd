import { OrderBlacklist } from "./order.blacklist.model.js";
import { normalizeBDPhone } from "./order.fraud.policy.js";

export async function listBlacklist(req, res, next) {

  try {

    const page = Math.min(
      10000,
      Math.max(1, parseInt(req.query.page, 10) || 1)
    );

    const limit = 20;

    const filter = { active: true };

    const [data, total] = await Promise.all([

      OrderBlacklist.find(filter)
        .sort({ updatedAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      OrderBlacklist.countDocuments(filter)

    ]);

    res.set("Cache-Control", "no-store");

    return res.json({
      success: true,
      data,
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


export async function blockCustomer(req, res, next) {

  try {

    const phone = normalizeBDPhone(req.body?.phone);

    const reason = typeof req.body?.reason === "string"
      ? req.body.reason.trim()
      : "";

    if (
      !phone ||
      reason.length < 5 ||
      reason.length > 500
    ) {

      return res.status(400).json({
        success: false,
        message: "Valid phone and blocking reason required"
      });

    }

    const data = await OrderBlacklist.findOneAndUpdate(

      { phone },

      {
        $set: {
          active: true,
          reason,
          blockedBy: req.user.id,
          blockedAt: new Date()
        },

        $unset: {
          unblockedAt: "",
          unblockedBy: "",
          unblockReason: ""
        }
      },

      {
        upsert: true,
        returnDocument: "after",
        runValidators: true
      }

    );

    res.set("Cache-Control", "no-store");

    return res.json({
      success: true,
      message: "Customer phone blocked",
      data
    });

  } catch (error) {

    next(error);

  }

}


export async function unblockCustomer(req, res, next) {

  try {

    const phone = normalizeBDPhone(req.params.phone);

    const reason = typeof req.body?.reason === "string"
      ? req.body.reason.trim()
      : "";

    if (
      !phone ||
      reason.length < 5 ||
      reason.length > 500
    ) {

      return res.status(400).json({
        success: false,
        message: "Valid phone and unblock reason required"
      });

    }

    const data = await OrderBlacklist.findOneAndUpdate(

      {
        phone,
        active: true
      },

      {
        $set: {
          active: false,
          unblockedAt: new Date(),
          unblockedBy: req.user.id,
          unblockReason: reason
        }
      },

      {
        returnDocument: "after",
        runValidators: true
      }

    );

    if (!data) {

      return res.status(404).json({
        success: false,
        message: "Active blacklist entry not found"
      });

    }

    res.set("Cache-Control", "no-store");

    return res.json({
      success: true,
      message: "Customer unblocked",
      data
    });

  } catch (error) {

    next(error);

  }

}
