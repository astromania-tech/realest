/**
 * Email dev logger — prints outgoing emails to the terminal in development
 * instead of sending them via Resend.
 *
 * Controlled by EMAIL_DEV_PRINT_ONLY:
 * - "true"  → always print, never hit Resend (dev default)
 * - "false" → always send via Resend, even locally
 * - unset   → print when NODE_ENV !== "production", send in production
 */

export interface DevEmailPayload {
  from: string;
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  replyTo?: string;
  /** Label to identify the call site, e.g. "emailService:sendReactEmail" */
  tag?: string;
}

export function isEmailDevPrintMode(): boolean {
  const flag = process.env.EMAIL_DEV_PRINT_ONLY?.trim().toLowerCase();
  if (flag === "true") return true;
  if (flag === "false") return false;
  return process.env.NODE_ENV !== "production";
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<\/(p|div|h\d|li|tr|table|br)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
}

export function printDevEmail(payload: DevEmailPayload): void {
  const to = Array.isArray(payload.to) ? payload.to.join(", ") : payload.to;
  const bodyText =
    payload.text?.trim() ||
    (payload.html ? stripHtml(payload.html) : "(no body)");
  const preview = bodyText.length > 2000 ? `${bodyText.slice(0, 2000)}\n…[truncated]` : bodyText;

  console.log("\n================================================");
  console.log("DEV EMAIL (not sent via Resend)");
  if (payload.tag) console.log(`source   : ${payload.tag}`);
  console.log(`from     : ${payload.from}`);
  console.log(`to       : ${to}`);
  console.log(`subject  : ${payload.subject}`);
  if (payload.replyTo) console.log(`reply-to : ${payload.replyTo}`);
  console.log("------------------------------------------------");
  console.log(preview);
  console.log("================================================\n");
}

export function devEmailResult(prefix = "dev"): { success: boolean; messageId: string } {
  return {
    success: true,
    messageId: `${prefix}-${Date.now().toString(36)}`,
  };
}
