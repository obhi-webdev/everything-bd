import test from "node:test";
import assert from "node:assert/strict";

import {
  normalizeBDPhone,
  requiresFraudApproval
} from "./order.fraud.policy.js";

test("Local phone normalized", () => {
  assert.equal(
    normalizeBDPhone("01700000000"),
    "01700000000"
  );
});

test("International phone normalized", () => {
  assert.equal(
    normalizeBDPhone("+8801700000000"),
    "01700000000"
  );
});

test("Phone with country prefix normalized", () => {
  assert.equal(
    normalizeBDPhone("8801700000000"),
    "01700000000"
  );
});

test("Invalid phone rejected", () => {
  assert.equal(normalizeBDPhone("12345"), null);
  assert.equal(normalizeBDPhone("01200000000"), null);
});

const high = {
  fraud: {
    requiresReview: true,
    reviewStatus: "pending"
  }
};

test("Unapproved confirmation blocked", () => {
  assert.equal(
    requiresFraudApproval(high, "confirmed"),
    true
  );
});

test("Unapproved processing blocked", () => {
  assert.equal(
    requiresFraudApproval(high, "processing"),
    true
  );
});

test("Unapproved shipment blocked", () => {
  assert.equal(
    requiresFraudApproval(high, "shipped"),
    true
  );
});

test("Cancellation allowed for flagged order", () => {
  assert.equal(
    requiresFraudApproval(high, "cancelled"),
    false
  );
});

test("Approved order can ship", () => {

  const approved = {
    fraud: {
      requiresReview: true,
      reviewStatus: "approved"
    }
  };

  assert.equal(
    requiresFraudApproval(approved, "shipped"),
    false
  );

});

test("Rejected review cannot process", () => {

  assert.equal(
    requiresFraudApproval({
      fraud: {
        requiresReview: true,
        reviewStatus: "rejected"
      }
    }, "processing"),
    true
  );

});

test("Historical order remains compatible", () => {

  assert.equal(
    requiresFraudApproval({}, "confirmed"),
    false
  );

});

import {
  canTrackPurchase
} from "./order.fraud.policy.js";

test("Low risk purchase tracking allowed", () => {
  assert.equal(canTrackPurchase({
    version: 1,
    level: "low",
    requiresReview: false,
    reviewStatus: "not_required"
  }), true);
});

test("Medium risk purchase tracking allowed", () => {
  assert.equal(canTrackPurchase({
    version: 1,
    level: "medium",
    requiresReview: false,
    reviewStatus: "not_required"
  }), true);
});

test("High risk purchase tracking suppressed", () => {
  assert.equal(canTrackPurchase({
    version: 1,
    level: "high",
    requiresReview: true,
    reviewStatus: "pending"
  }), false);
});

test("Critical risk purchase tracking suppressed", () => {
  assert.equal(canTrackPurchase({
    version: 1,
    level: "critical",
    requiresReview: true,
    reviewStatus: "pending"
  }), false);
});

test("Rejected review never tracks purchase", () => {
  assert.equal(canTrackPurchase({
    version: 1,
    level: "low",
    requiresReview: false,
    reviewStatus: "rejected"
  }), false);
});

test("Missing fraud assessment fails closed", () => {
  assert.equal(canTrackPurchase(null), false);
  assert.equal(canTrackPurchase({}), false);
});

test("Unknown risk level fails closed", () => {
  assert.equal(canTrackPurchase({
    version: 1,
    level: "unknown"
  }), false);
});

test("Manual review flag suppresses purchase", () => {
  assert.equal(canTrackPurchase({
    version: 1,
    level: "medium",
    requiresReview: true,
    reviewStatus: "pending"
  }), false);
});

test("Approved high risk does not replay purchase automatically", () => {
  assert.equal(canTrackPurchase({
    version: 1,
    level: "high",
    requiresReview: true,
    reviewStatus: "approved"
  }), false);
});

test("Missing fraud version cannot track purchase", () => {
  assert.equal(canTrackPurchase({
    level: "low",
    requiresReview: false,
    reviewStatus: "not_required"
  }), false);
});

test("Invalid fraud version cannot track purchase", () => {
  assert.equal(canTrackPurchase({
    version: "invalid",
    level: "low",
    requiresReview: false,
    reviewStatus: "not_required"
  }), false);
});

test("Missing review state cannot track purchase", () => {
  assert.equal(canTrackPurchase({
    version: 1,
    level: "low",
    requiresReview: false
  }), false);
});

test("Missing review flag cannot track purchase", () => {
  assert.equal(canTrackPurchase({
    version: 1,
    level: "low",
    reviewStatus: "not_required"
  }), false);
});

test("Pending review suppresses purchase", () => {
  assert.equal(canTrackPurchase({
    version: 1,
    level: "low",
    requiresReview: false,
    reviewStatus: "pending"
  }), false);
});
