import test from "node:test";
import assert from "node:assert/strict";
import { calculateFraudRisk } from "./order.fraud.js";

const now = new Date("2026-01-01T12:00:00Z");

const input = {
  customer: {
    phone: "01700000000"
  },
  items: [{
    productId: "507f1f77bcf86cd799439011",
    quantity: 1
  }],
  shippingAddress: {
    district: "Mymensingh",
    area: "Sadar",
    address: "Test customer address"
  }
};

function historyOrder(minutes, status = "pending", same = false) {

  return {
    createdAt: new Date(
      now.getTime() - minutes * 60000
    ),
    orderStatus: status,

    items: same ? input.items : [{
      product: "507f1f77bcf86cd799439012",
      quantity: 1
    }],

    shippingAddress: input.shippingAddress
  };

}

test("New customer is low risk", () => {

  const risk = calculateFraudRisk(input, [], now);

  assert.equal(risk.score, 0);
  assert.equal(risk.level, "low");
  assert.equal(risk.requiresReview, false);

});

test("Three rapid orders are flagged", () => {

  const risk = calculateFraudRisk(input, [
    historyOrder(1),
    historyOrder(2),
    historyOrder(3)
  ], now);

  assert.equal(risk.score, 35);
  assert.equal(risk.level, "medium");

});

test("High daily order frequency", () => {

  const risk = calculateFraudRisk(input, [
    historyOrder(40),
    historyOrder(50),
    historyOrder(60),
    historyOrder(70),
    historyOrder(80)
  ], now);

  assert.equal(risk.score, 20);

});

test("Repeated cancelled orders", () => {

  const risk = calculateFraudRisk(input, [
    historyOrder(1500, "cancelled"),
    historyOrder(2500, "returned"),
    historyOrder(3500, "cancelled")
  ], now);

  assert.equal(risk.score, 30);
  assert.equal(risk.history.failureRate, 100);

});

test("Similar recent order is flagged", () => {

  const risk = calculateFraudRisk(input, [
    historyOrder(5, "pending", true)
  ], now);

  assert.equal(risk.score, 35);

});

test("Cancelled duplicate is not penalized twice", () => {

  const risk = calculateFraudRisk(input, [
    historyOrder(5, "cancelled", true)
  ], now);

  assert.equal(risk.score, 0);

});

test("High risk requires manual review", () => {

  const risk = calculateFraudRisk(input, [
    historyOrder(1, "pending", true),
    historyOrder(2),
    historyOrder(3)
  ], now);

  assert.equal(risk.score, 70);
  assert.equal(risk.level, "high");
  assert.equal(risk.requiresReview, true);
  assert.equal(risk.reviewStatus, "pending");

});

test("Critical risk score is capped at 100", () => {

  const risk = calculateFraudRisk(input, [
    historyOrder(1, "pending", true),
    historyOrder(2),
    historyOrder(3),
    historyOrder(4),
    historyOrder(5),
    historyOrder(2000, "cancelled"),
    historyOrder(3000, "returned"),
    historyOrder(4000, "cancelled")
  ], now);

  assert.equal(risk.score, 100);
  assert.equal(risk.level, "critical");

});

test("Trusted delivery history reduces risk", () => {

  const risk = calculateFraudRisk(input, [
    historyOrder(1),
    historyOrder(2),
    historyOrder(3),
    historyOrder(2000, "delivered"),
    historyOrder(3000, "delivered"),
    historyOrder(4000, "delivered")
  ], now);

  assert.equal(risk.score, 20);
  assert.equal(risk.level, "low");

});

test("Risk cannot become negative", () => {

  const risk = calculateFraudRisk(input, [
    historyOrder(2000, "delivered"),
    historyOrder(3000, "delivered"),
    historyOrder(4000, "delivered")
  ], now);

  assert.equal(risk.score, 0);

});

test("Orders older than 90 days are excluded", () => {

  const risk = calculateFraudRisk(input, [
    historyOrder(100 * 24 * 60, "cancelled")
  ], now);

  assert.equal(risk.history.totalOrders, 0);
  assert.equal(risk.score, 0);

});
