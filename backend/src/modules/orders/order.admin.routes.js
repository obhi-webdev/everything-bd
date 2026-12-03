import {
  listFraudOrders,
  reviewFraudOrder,
  enforceFraudReview
} from "./order.fraud.admin.js";

import { archiveAdminOrder, restoreAdminOrder } from "./order.admin.controller.js";
import { Router } from "express";

import {
  requireAuth,
  requireRole
} from "../../middlewares/requireAuth.js";

import {
  listAdminOrders,
  getAdminOrder,
  updateAdminOrderStatus
} from "./order.admin.controller.js";

import { getAdminAnalytics } from "./order.analytics.controller.js";

import {
  listBlacklist,
  blockCustomer,
  unblockCustomer
} from "./order.blacklist.admin.js";

const router = Router();

router.use(requireAuth);
router.use(requireRole("admin"));

router.get("/analytics", getAdminAnalytics);
router.get("/", listAdminOrders);


router.get("/fraud/blacklist", listBlacklist);
router.post("/fraud/blacklist", blockCustomer);
router.patch("/fraud/blacklist/:phone/unblock", unblockCustomer);

router.get("/fraud/monitor", listFraudOrders);

router.patch("/fraud/:id/review", reviewFraudOrder);

router.patch("/:id/status", enforceFraudReview, updateAdminOrderStatus);
router.delete("/:id", archiveAdminOrder);
router.post("/:id/restore", restoreAdminOrder);
router.get("/:id", getAdminOrder);

export default router;
