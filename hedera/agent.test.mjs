import assert from "node:assert/strict";
import test from "node:test";
import { assess, parseUnits } from "./agent.mjs";

const position = {
  debt: parseUnits("0.4"),
  weighted: parseUnits("0.44"),
  health: parseUnits("1.10"),
  cap: parseUnits("0.06"),
  expiry: 200n,
};
const policy = { trigger: parseUnits("1.15"), target: parseUnits("1.20"), now: 100n };

test("rounds up the smallest repayment that reaches the target", () => {
  const decision = assess(position, policy);
  assert.equal(decision.decision, "candidate");
  assert.equal(decision.amount, parseUnits("0.04"));
  assert.ok(position.weighted * parseUnits("1") / (position.debt - decision.amount) >= policy.target);
});

test("refuses a sub-target repayment if the required amount exceeds the cap", () => {
  assert.equal(assess({ ...position, cap: parseUnits("0.02") }, policy).reason, "over-cap");
});

test("waits above the trigger and refuses stale or already breached positions", () => {
  assert.equal(assess({ ...position, health: parseUnits("1.30") }, policy).decision, "wait");
  assert.equal(assess({ ...position, health: parseUnits("0.99") }, policy).reason, "already-below-threshold");
  assert.equal(assess({ ...position, expiry: policy.now }, policy).reason, "budget-expired");
});
