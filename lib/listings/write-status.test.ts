import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canClientUpdateListingStatus,
  parseClientListingWriteState,
  resolveListingCreateState,
} from "./write-status";

test("omitted create status means draft and explicit submit intent means pending validation", () => {
  const omitted = parseClientListingWriteState({});
  assert.equal(omitted.ok, true);
  if (omitted.ok) {
    assert.deepEqual(resolveListingCreateState(omitted.status), { isDraft: true, status: "draft" });
  }

  const submit = parseClientListingWriteState({ status: "pending_ml_validation" });
  assert.equal(submit.ok, true);
  if (submit.ok) {
    assert.deepEqual(resolveListingCreateState(submit.status), {
      isDraft: false,
      status: "pending_ml_validation",
    });
  }
});

test("invalid statuses and client verification outcomes are rejected", () => {
  for (const status of ["live", "rejected", "pending_vetting", "active", null]) {
    assert.equal(parseClientListingWriteState({ status }).ok, false);
  }
  assert.equal(parseClientListingWriteState({ verification_status: "verified" }).ok, false);
});

test("PUT permits draft saves and draft-to-pending submits only", () => {
  assert.equal(canClientUpdateListingStatus("draft", "draft"), true);
  assert.equal(canClientUpdateListingStatus("draft", "pending_ml_validation"), true);
  assert.equal(canClientUpdateListingStatus("pending_ml_validation", "pending_ml_validation"), true);
  assert.equal(canClientUpdateListingStatus("pending_ml_validation", "draft"), false);
  assert.equal(canClientUpdateListingStatus("live", "pending_ml_validation"), false);
  assert.equal(canClientUpdateListingStatus("pending_correction", "pending_ml_validation"), false);
  assert.equal(canClientUpdateListingStatus("rejected", "pending_ml_validation"), false);
});
