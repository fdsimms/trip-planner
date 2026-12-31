import { randomUUID } from "node:crypto";
import { APP_NAME } from "../../shared/app.ts";
import { type Draft, draftLine } from "../../shared/sent.ts";
import { dayText } from "../../shared/dates.ts";

export interface Mail { to: string; subject: string; /** For mail apps that don't show HTML. */ text: string; html: string; link: string }

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// The look of every email (the owner's pick, 29 December 2026, over a plain one and a card with a teal header): the app's mark,
// the route from it across the top, and a tile for a day. Tables and styles on each tag, because mail apps drop the rest.
const INK = "#13262d", SOFT = "#48606a", LINE = "#d5dee1", SEA = "#0d5566", TEAL = "#14677a", SUN = "#f5bd1f";
const TABLE = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse"`;
const dot = (color: string) => `<td width="12"><div style="width:12px;height:12px;border-radius:6px;background:${color};font-size:0;line-height:0">&nbsp;</div></td>`;
const route = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:18px 0 22px"><tr>${dot(SUN)}<td><div style="border-top:3px dashed ${TEAL};font-size:0;line-height:0">&nbsp;</div></td>${dot("#c23b2a")}</tr></table>`;
/** `body` is HTML. `link` is any link into the app: the mark is loaded from the same site. */
function page(link: string, heading: string, body: string) {
  const mark = `<img src="${escape(link.split("/#")[0])}/icon-180.png" width="32" height="32" alt="" style="display:block;border:0;border-radius:7px">`;
  return `<div style="background:#fff;color:${INK};font-family:system-ui,-apple-system,sans-serif"><div style="max-width:480px;margin:0 auto;padding:28px 24px"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="padding-right:10px">${mark}</td><td style="font-size:18px;font-weight:800;color:${INK}">${APP_NAME}</td></tr></table>${route}<h1 style="margin:0 0 14px;font-size:28px;line-height:1.2">${escape(heading)}</h1>${body}</div></div>`;
}
const p = (text: string, more = "") => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;${more}">${escape(text)}</p>`;
const button = (href: string, text: string) => `<p style="margin:20px 0 24px"><a href="${escape(href)}" style="display:inline-block;background:${SUN};color:${INK};font-weight:700;font-size:16px;text-decoration:none;padding:14px 22px;border-radius:12px">${escape(text)}</a></p>`;
/** A thing read from an email, with its day on a tile beside it when it has one. */
function readRow(title: string, day: string | null) {
  const [month, date] = day ? dayText(day).split(" ") : [];
  const tile = day ? `<td width="86" style="padding:12px 14px 12px 0"><div style="width:72px;background:${TEAL};color:#fff;border-radius:12px;text-align:center;padding:7px 0;line-height:1.15"><div style="font-size:11px;font-weight:700;text-transform:uppercase">${month}</div><div style="font-size:24px;font-weight:800">${date}</div></div></td>` : "";
  return `${TABLE}><tr style="border-top:1px solid ${LINE};border-bottom:1px solid ${LINE}">${tile}<td style="padding:14px 0;font-size:17px;font-weight:700">${escape(title)}</td></tr></table>`;
}

/** The code comes first in the subject, so it can be read off a notification. */
export function signInMail(to: string, code: string, link: string, minutes: number): Mail {
  const works = `It works for ${minutes} minutes.`, or = "Or open this link to sign in on this phone or computer:", no = "Didn't ask for this? You can ignore it. Nobody can sign in without the code.";
  return {
    to, link, subject: `${code} is your code to sign in to ${APP_NAME}`,
    text: `Your code is ${code}. ${works}\n\n${or}\n${link}\n\n${no}`,
    html: page(link, `Sign in to ${APP_NAME}`, `${p("Your code is")}<div style="margin:0 0 16px;background:#fdf0c8;border-radius:12px;padding:16px;text-align:center;font-size:34px;font-weight:800;letter-spacing:8px">${escape(code)}</div>${p(works)}${p("Or sign in on this phone or computer:")}${button(link, `Sign in to ${APP_NAME}`)}${p(no, `color:${SOFT};font-size:14px`)}`),
  };
}

/** To a planner: someone says part of a place isn't right. Everything in it was typed by somebody, so none of it is HTML. */
export function problemMail(to: string, m: { subject: string; trip: string; place: string; /** One, or a few when it's a hotel. */ answers: string[]; note: string; /** Who answered for them, or "". */ from: string; link: string; stop: string }): Mail {
  const said = m.note ? `“${m.note}”` : "";
  return {
    to, link: m.link, subject: `${m.subject} (${m.trip})`,
    text: `${m.place}\n${m.answers.join("\n")}\n${said}${m.from && `\n${m.from}`}\n\nSee the answers:\n${m.link}\n\nStop these emails for this trip:\n${m.stop}\n`,
    html: page(m.link, m.place, `<div style="border-left:5px solid ${SUN};padding:4px 0 4px 14px">${m.answers.map((a) => `<p style="margin:0;font-size:16px;line-height:1.5;font-weight:700">${escape(a)}</p>`).join("")}${said && p(said, "margin:0")}${m.from && p(m.from, "margin:0")}</div>${button(m.link, "See the answers")}<p style="margin:0;font-size:14px"><a href="${escape(m.stop)}" style="color:${SEA}">Stop these emails for this trip</a></p>`),
  };
}

/** To a planner: someone says they aren't coming anymore. The note is theirs, so it isn't HTML. */
export function leavingMail(to: string, m: { name: string; trip: string; note: string; link: string; stop: string }): Mail {
  const title = `${m.name} isn't coming anymore`, next = `${m.name} is on the trip until one of you takes them off. That page shows what else it changes first.`;
  const said = m.note ? `“${m.note}”` : "";
  return {
    to, link: m.link, subject: `${title} (${m.trip})`,
    text: `${title}\n${said && `${said}\n`}\n${next}\n\nSee who's coming:\n${m.link}\n\nStop these emails for this trip:\n${m.stop}\n`,
    html: page(m.link, title, `${said && `<div style="border-left:5px solid ${SUN};padding:4px 0 4px 14px;margin:0 0 16px">${p(said, "margin:0")}</div>`}${p(next)}${button(m.link, "See who's coming")}<p style="margin:0;font-size:14px"><a href="${escape(m.stop)}" style="color:${SEA}">Stop these emails for this trip</a></p>`),
  };
}

/** Once a day, to someone without notifications: what needs them, with each trip by itself when there's more than one. Titles were typed by somebody. */
export function needMail(to: string, trips: { name: string; trip: string; rows: { title: string; under: string }[]; link: string; stop: string }[]): Mail {
  const n = trips.reduce((sum, t) => sum + t.rows.length, 0), title = n === 1 ? "1 thing needs you" : `${n} things need you`, one = trips.length === 1, [{ name, link }] = trips;
  const row = (r: { title: string; under: string }) => `<div style="border-top:1px solid ${LINE};padding:14px 0"><b style="font-size:17px">${escape(r.title)}</b>${r.under && `<br><span style="color:${SOFT};font-size:16px">${escape(r.under)}</span>`}</div>`;
  const stop = "Stop these emails for this trip";
  return {
    to, link, subject: one ? `${title} (${trips[0].trip})` : title,
    text: `Hi ${name}, ${title}\n${trips.map((t) => `${one ? "" : `\n${t.trip}\n`}${t.rows.map((r) => `\n${r.title}${r.under && `\n${r.under}`}\n`).join("")}\nOpen the trip:\n${t.link}\n\n${stop}:\n${t.stop}\n`).join("")}`,
    html: page(link, `Hi ${name}, ${title}`, trips.map((t) => `${one ? "" : `<h2 style="margin:28px 0 12px;font-size:20px">${escape(t.trip)}</h2>`}${t.rows.map(row).join("")}<div style="border-top:1px solid ${LINE}"></div>${button(t.link, "Open the trip")}<p style="margin:0;font-size:14px"><a href="${escape(t.stop)}" style="color:${SEA}">${stop}</a></p>`).join("")),
  };
}

/** Says an email they sent in arrived, and what was read from it. `planner` is who'll check it, or null when that's them. */
export function sentInMail(to: string, name: string, drafts: Draft[], planner: string | null, link: string): Mail {
  const found = drafts.map((d) => ({ title: draftLine(d), day: d.what === "plan" ? d.day : d.checkIn }));
  const read = found.map((f) => (f.day ? `${f.title} (${dayText(f.day)})` : f.title));
  const next = planner ? `${planner} will check it and add it to the trip. You don't need to do anything else.` : "Open the trip to check it and add it.";
  const lines = [`Hi ${name},`, ...(read.length ? ["This is what we read:", ...read] : ["We couldn't read it, but it's been kept."]), read.length ? next : planner ? `${planner} can still see what you sent. You don't need to send it again.` : next];
  const subject = read.length ? "We got what you sent" : "We got it, but couldn't read it";
  const body = read.length
    ? `${p(`Hi ${name}, this is what we read:`)}${found.map((f) => readRow(f.title, f.day)).join("")}${p(next, "margin-top:16px")}`
    : lines.map((l) => p(l)).join("");
  return {
    to, link, subject,
    text: `${lines.join("\n\n")}\n\n${link}\n`,
    html: page(link, subject, `${body}${button(link, `Open ${APP_NAME}`)}`),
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
