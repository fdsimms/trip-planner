import { randomUUID } from "node:crypto";
import { APP_NAME } from "../../shared/app.ts";
import { type Draft, draftLine } from "../../shared/sent.ts";
import { dayText } from "../../shared/dates.ts";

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

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** To a planner: someone says part of a place isn't right. Everything in it was typed by somebody, so none of it is HTML. */
export function problemMail(to: string, m: { subject: string; trip: string; place: string; answer: string; note: string; link: string; stop: string }): Mail {
  const p = (text: string, more = "") => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;${more}">${escape(text)}</p>`;
  const said = m.note ? `“${m.note}”` : "";
  return {
    to, link: m.link, subject: `${m.subject} (${m.trip})`,
    text: `${m.place}\n${m.answer}\n${said}\n\nSee the answers:\n${m.link}\n\nStop these emails for this trip:\n${m.stop}\n`,
    html: `<div style="font-family:system-ui,sans-serif;color:#13262d;max-width:480px;margin:0 auto;padding:24px">${p(m.place, "font-weight:700")}${p(m.answer)}${said && p(said)}<p style="margin:0 0 24px"><a href="${escape(m.link)}" style="display:inline-block;background:#f5bd1f;color:#13262d;font-weight:700;font-size:16px;text-decoration:none;padding:14px 20px;border-radius:12px">See the answers</a></p><p style="margin:0;font-size:14px"><a href="${escape(m.stop)}" style="color:#0d5566">Stop these emails for this trip</a></p></div>`,
  };
}

/** Says an email they sent in arrived, and what was read from it. `planner` is who'll check it, or null when that's them. */
export function sentInMail(to: string, name: string, drafts: Draft[], planner: string | null, link: string): Mail {
  const read = drafts.map((d) => {
    const day = d.what === "plan" ? d.day : d.checkIn;
    return day ? `${draftLine(d)} (${dayText(day)})` : draftLine(d);
  });
  const next = planner ? `${planner} will check it and add it to the trip. You don't need to do anything else.` : "Open the trip to check it and add it.";
  const lines = [`Hi ${name},`, ...(read.length ? ["This is what we read:", ...read] : ["We couldn't read it, but it's been kept."]), read.length ? next : planner ? `${planner} can still see what you sent. You don't need to send it again.` : next];
  return {
    to, link, subject: read.length ? "We got what you sent" : "We got it, but couldn't read it",
    text: `${lines.join("\n\n")}\n\n${link}\n`,
    html: `<div style="font-family:system-ui,sans-serif;color:#13262d;max-width:480px;margin:0 auto;padding:24px;font-size:16px;line-height:1.5">${lines.map((l) => `<p style="margin:0 0 16px">${escape(l)}</p>`).join("")}<p><a href="${escape(link)}">Open ${APP_NAME}</a></p></div>`,
  };
}

const TRIES = 3;
/** Sends through Resend (https://resend.com/docs/api-reference/emails/send-email). Someone is waiting for it, so it doesn't try for long. */
export function resend(apiKey: string, from: string) {
  return async (m: Mail) => {
    // The same for every try, so one that went out before its answer was lost isn't sent twice.
    const once = randomUUID();
    for (let n = 1; ; n++) {
      let why: string, again = true;
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": once },
          body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.text, html: m.html }),
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) return;
        why = `Resend answered ${res.status}: ${(await res.text()).slice(0, 300)}`;
        again = res.status >= 500 || res.status === 429;
      } catch (e) {
        why = `Couldn't reach Resend: ${(e as Error).message}`;
      }
      if (!again || n >= TRIES) throw new Error(why);
      await new Promise((r) => setTimeout(r, n * 700));
    }
  };
}
