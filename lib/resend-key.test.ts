import assert from "node:assert/strict";
import test from "node:test";
import { executeBulkSend } from "./emailBulkSender.ts";
import {
  adminNotificationSkipReason,
  isResendConfigured,
  resendApiKey,
  resendSkipReason,
  resolveResendAction,
} from "./resend-key.ts";

test("missing key is not configured", () => {
  assert.equal(isResendConfigured({}), false);
  assert.equal(isResendConfigured({ RESEND_API_KEY: "" }), false);
  assert.equal(isResendConfigured({ RESEND_API_KEY: "   " }), false);
});

test("present key is configured", () => {
  assert.equal(isResendConfigured({ RESEND_API_KEY: "re_test" }), true);
});

test("production with key always sends (local skip cannot win)", () => {
  const env = { RESEND_API_KEY: "re_prod", VERCEL_ENV: "production" };
  assert.equal(resolveResendAction(env), "send");
  assert.equal(resendSkipReason(env), null);
  assert.equal(resendApiKey(env), "re_prod");
});

test("preview with key still sends", () => {
  const env = { RESEND_API_KEY: "re_preview", VERCEL_ENV: "preview" };
  assert.equal(resolveResendAction(env), "send");
  assert.equal(resendSkipReason(env), null);
});

test("local with key still sends", () => {
  const env = { RESEND_API_KEY: "re_local", NODE_ENV: "development" };
  assert.equal(resolveResendAction(env), "send");
  assert.equal(resendSkipReason(env), null);
});

test("local without key skips", () => {
  assert.equal(resolveResendAction({ NODE_ENV: "development" }), "skip-local");
  assert.match(resendSkipReason({ NODE_ENV: "development" })!, /local/);
  assert.equal(resendApiKey({ NODE_ENV: "development" }), null);
});

test("production without key is not the local skip", () => {
  const env = { VERCEL_ENV: "production" };
  assert.equal(resolveResendAction(env), "missing-on-production");
  assert.equal(resendSkipReason(env), "RESEND_API_KEY not configured");
  assert.doesNotMatch(resendSkipReason(env)!, /local/);
});

test("key present wins over missing VERCEL_ENV", () => {
  assert.equal(resolveResendAction({ RESEND_API_KEY: "re_x" }), "send");
});

test("admin notify uses the same local skip as other mail", () => {
  const env = { NODE_ENV: "development" };
  assert.equal(adminNotificationSkipReason(env), resendSkipReason(env));
  assert.match(adminNotificationSkipReason(env)!, /local/);
});

test("admin notify with key still needs ADMIN_EMAIL", () => {
  assert.equal(
    adminNotificationSkipReason({ RESEND_API_KEY: "re_x" }),
    "Admin notifications not configured",
  );
});

test("admin notify sends when key and ADMIN_EMAIL are set", () => {
  assert.equal(
    adminNotificationSkipReason({
      RESEND_API_KEY: "re_prod",
      ADMIN_EMAIL: "ops@realest.ng",
      VERCEL_ENV: "production",
    }),
    null,
  );
});

test("bulk email sender prints locally without a Resend key", async () => {
  const previousKey = process.env.RESEND_API_KEY;
  const previousPrintMode = process.env.EMAIL_DEV_PRINT_ONLY;
  const previousLog = console.log;
  delete process.env.RESEND_API_KEY;
  process.env.EMAIL_DEV_PRINT_ONLY = "true";
  console.log = () => {};

  try {
    const broadcast = await executeBulkSend({
      mode: "broadcast",
      audience_id: "aud_test",
      from: "test@example.com",
      subject: "Test broadcast",
      html: "<p>Test</p>",
      text: "Test",
    });
    const batch = await executeBulkSend({
      mode: "batch",
      recipients: [{ email: "recipient@example.com" }],
      from: "test@example.com",
      subject: "Test batch",
      html: "<p>Test</p>",
      text: "Test",
    });

    assert.equal(broadcast.success, true);
    assert.equal(broadcast.sent, 1);
    assert.equal(batch.success, true);
    assert.equal(batch.sent, 1);
  } finally {
    if (previousKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousKey;
    if (previousPrintMode === undefined) delete process.env.EMAIL_DEV_PRINT_ONLY;
    else process.env.EMAIL_DEV_PRINT_ONLY = previousPrintMode;
    console.log = previousLog;
  }
});

test("bulk email sender returns a configuration error when sending without a key", async () => {
  const previousKey = process.env.RESEND_API_KEY;
  const previousPrintMode = process.env.EMAIL_DEV_PRINT_ONLY;
  delete process.env.RESEND_API_KEY;
  process.env.EMAIL_DEV_PRINT_ONLY = "false";

  try {
    const result = await executeBulkSend({
      mode: "broadcast",
      audience_id: "aud_test",
      from: "test@example.com",
      subject: "Test broadcast",
      html: "<p>Test</p>",
      text: "Test",
    });

    assert.equal(result.success, false);
    assert.equal(result.error, "RESEND_API_KEY not configured");
  } finally {
    if (previousKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousKey;
    if (previousPrintMode === undefined) delete process.env.EMAIL_DEV_PRINT_ONLY;
    else process.env.EMAIL_DEV_PRINT_ONLY = previousPrintMode;
  }
});
