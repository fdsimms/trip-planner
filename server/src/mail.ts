import { randomUUID } from "node:crypto";
import { APP_NAME } from "../../shared/app.ts";

export interface Mail { to: string; subject: string; /** For mail apps that don't show HTML. */ text: string; html: string; link: string }

/** The code comes first in the subject, so it can be read off a notification. */
export function signInMail(to: string, code: string, link: string, minutes: number): Mail {
  const works = `It works for ${minutes} minutes.`, or = "Or open this link to sign in on this phone or computer:", no = "Didn't ask for this? You can ignore it. Nobody can sign in without the code.";
  const p = (html: string, more = "") => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;${more}">${html}</p>`;
  return {
    to, link, subject: `${code} is your code to sign in to ${APP_NAME}`,
    text: `Your code is ${code}. ${works}\n\n${or}\n${link}\n\n${no}`,
    html: `<div style="font-family:system-ui,sans-serif;color:#13262d;max-width:480px;margin:0 auto;padding:24px">${p("Your code is")}${p(code, "font-size:32px;font-weight:700;letter-spacing:6px")}${p(works)}${p(or)}<p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;background:#f5bd1f;color:#13262d;font-weight:700;font-size:16px;text-decoration:none;padding:14px 20px;border-radius:12px">Sign in to ${APP_NAME}</a></p>${p(no, "color:#48606a")}</div>`,
  };
}

const TRIES = 3;
/** Sends through Resend (https://resend.com/docs/api-reference/emails/send-email). Someone is waiting for it, so it doesn't try for long. */
export function resend(apiKey: string, from: string) {
  return async (m: Mail) => {
    // The same for every try, so one that went out before its answer was lost isn't sent twice.
    const once = randomUUID();
    for (let n = 1; ; n++) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": once },
        body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.text, html: m.html }),
        signal: AbortSignal.timeout(8000),
      }).catch((e: Error) => e);
      if (res instanceof Response && res.ok) return;
      const why = res instanceof Response ? `Resend answered ${res.status}: ${(await res.text()).slice(0, 300)}` : `Couldn't reach Resend: ${res.message}`;
      if (n >= TRIES || (res instanceof Response && res.status < 500 && res.status !== 429)) throw new Error(why);
      await new Promise((r) => setTimeout(r, n * 700));
    }
  };
}
