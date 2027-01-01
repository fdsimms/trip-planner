import { useState } from "react";
import type { Item, Stay } from "../../shared/types.ts";
import { addressMessage, howToGetIn, itemMessage, owesMessage } from "../../shared/sending.ts";
import { isTravel } from "../../shared/flights.ts";
import { wokeIn } from "../../shared/rules.ts";
import { useTrip } from "./ctx.ts";
import { inApp } from "./phone.ts";
import { MessageSheet } from "./Remind.tsx";
import { Btn, Icon } from "./ui.tsx";

// The buttons that write a message about what's in front of somebody, for them to send from their own phone. What each says is shared/sending.ts.
const CHANGE = "Change anything you like. You choose how to send it, such as a text.";

/** A button, and the message it writes. Nothing when there's nothing to say. */
function SendThis({ label, title = label, kind = "ghost", text, hint = CHANGE, extra }: { label: string; title?: string; kind?: string; text: string; hint?: string; extra?: Parameters<typeof MessageSheet>[0]["extra"] }) {
  const [open, setOpen] = useState(false);
  if (!text && !open) return null;
  return <><Btn kind={kind} onClick={() => setOpen(true)}><Icon name="share" size={20} />{label}</Btn>{open && <MessageSheet title={title} text={text} hint={hint} extra={extra} onClose={() => setOpen(false)} />}</>;
}

/** `text` is what `dayMessage` wrote. */
export const SendDay = ({ text }: { text: string }) => <SendThis label="Send this day" text={text} hint={`${CHANGE} Door codes, confirmation numbers and notes are left out.`} />;

/** For the place they're in tonight. */
export function SendAddress({ stay: s, night }: { stay: Stay; night: string }) {
  const { trip, me } = useTrip();
  const how = howToGetIn(s), what = [s.doorCode && "the door code", s.arriveNote && "the note about arriving"].filter(Boolean).join(", and ");
  return <SendThis label="Send the address" kind="lined" text={addressMessage(s, wokeIn(trip, me, night)?.id !== s.id)} extra={how ? { ask: "Put in how to get in?", hint: `${what.charAt(0).toUpperCase()}${what.slice(1)}.`, text: how } : undefined} />;
}

export function SendOwes() {
  const { trip } = useTrip();
  return <SendThis label="Send this list" title="Send who owes whom" text={owesMessage(trip)} />;
}

export const sendLabel = (i: Item) => `Send this ${i.kind === "boat" ? "boat ride" : isTravel(i.kind) ? i.kind : "activity"}`;
/** One flight, train or activity: the message, and a file for somebody's calendar. */
export function SendItem({ item: i, onClose }: { item: Item; onClose: () => void }) {
  const { trip } = useTrip();
  return <MessageSheet title={sendLabel(i)} text={itemMessage(trip, i)} hint={i.confirmation || i.note ? `${CHANGE} Confirmation numbers and notes are left out.` : CHANGE} onClose={onClose}><CalendarFile item={i} /></MessageSheet>;
}

/** A phone's browser offers its own way to send the file. The app opens it with a way to send it on, and a computer downloads it. */
function CalendarFile({ item: i }: { item: Item }) {
  const { trip, say } = useTrip();
  const at = `/api/trips/${trip.id}/items/${i.id}/calendar.ics`, name = `${i.title}.ics`, label = "Get a calendar file";
  if (inApp || !navigator.canShare || !matchMedia("(pointer: coarse)").matches) return <a className="btn" href={at} download>{label}</a>;
  return <Btn onClick={async () => {
    let file: File;
    try { const res = await fetch(at); if (!res.ok) throw new Error(); file = new File([await res.blob()], name, { type: "text/calendar" }); } catch { return say("Couldn't get the file. Check your internet and try again.", true); }
    if (navigator.canShare({ files: [file] })) try { return await navigator.share({ files: [file] }); } catch (e) { if ((e as Error).name === "AbortError") return; }
    // Some browsers don't send this kind of file, so it's downloaded.
    location.assign(at);
  }}>{label}</Btn>;
}
