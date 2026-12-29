// Mail coming in through Resend. Their webhook says only that something arrived, signed, and the email itself is asked
// for. The shapes are the ones in Resend's own `resend` package (6.51), and the signature is Standard Webhooks.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Email } from "./inbox.ts";

/** Whether a webhook really is from Resend, and recent. `secret` is the "whsec_..." shown with the webhook. */
export function signed(secret: string, headers: { id?: string; timestamp?: string; signature?: string }, body: string, now: Date): boolean {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature || Math.abs(now.getTime() / 1000 - Number(timestamp)) > 300 || !Number.isFinite(Number(timestamp))) return false;
  const want = createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64")).update(`${id}.${timestamp}.${body}`).digest();
  return signature.split(" ").some((s) => {
    const [version, value] = s.split(",");
    const got = Buffer.from(value ?? "", "base64");
    return version === "v1" && got.length === want.length && timingSafeEqual(got, want);
  });
}

const plain = (html: string) => html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ").replace(/<(br|\/p|\/div|\/tr|\/h\d|\/li)[^>]*>/gi, "\n").replace(/<\/t[dh]>/gi, " ").replace(/<[^>]+>/g, "")
  .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();

/** Gets an email and its attachments. The key has to be one with full access: a sending-only key can't read. */
export function resendInbox(apiKey: string, get: typeof fetch = fetch) {
  const ask = async (url: string, auth: boolean) => {
    const res = await get(url, { headers: auth ? { Authorization: `Bearer ${apiKey}` } : {}, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`Resend answered ${res.status} for ${new URL(url).pathname}`);
    return res;
  };
  return async (emailId: string): Promise<Email> => {
    const base = `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`;
    const e = (await (await ask(base, true)).json()) as { id: string; to?: string[]; received_for?: string[]; from: string; subject?: string; text?: string | null; html?: string | null; headers?: Record<string, string> | null; attachments?: unknown[] };
    const headers = Object.keys(e.headers ?? {}).map((h) => h.toLowerCase());
    const list = e.attachments?.length ? ((await (await ask(`${base}/attachments`, true)).json()) as { data: { filename?: string; content_type: string; size: number; download_url: string }[] }).data : [];
    // A few of a sensible size. A download link is signed already, so the key isn't sent to it.
    const files = await Promise.all(list.filter((a) => a.size <= 4 * 1024 * 1024).slice(0, 6).map(async (a) => ({ name: a.filename ?? "Attachment", type: a.content_type.split(";")[0].trim().toLowerCase(), bytes: new Uint8Array(await (await ask(a.download_url, false)).arrayBuffer()) })));
    return { id: e.id, to: [...(e.received_for ?? []), ...(e.to ?? [])], from: e.from, subject: e.subject ?? "", text: e.text?.trim() ? e.text : plain(e.html ?? ""), forwardedByRule: headers.includes("x-forwarded-to") || headers.includes("x-forwarded-for"), files };
  };
}
