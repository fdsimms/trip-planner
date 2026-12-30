import { useTrip } from "./ctx.ts";
import { LineLink } from "./Lines.tsx";
import { inApp } from "./phone.ts";
import { Btn, Sheet } from "./ui.tsx";

/** Someone's own days in their phone's calendar: a link their calendar reads again by itself, or a file that stays as it is. */
export function AddCalendar({ onClose }: { onClose: () => void }) {
  const { trip, act, say } = useTrip();
  const url = trip.calendar && `${location.origin}/api/calendar/${trip.calendar}.ics`, feed = url?.replace(/^https?:/, "webcal:");
  const copy = async () => { try { await navigator.clipboard.writeText(url!); say("Copied"); } catch { say("Couldn't copy it. Press and hold the link to copy it yourself.", true); } };
  return (
    <Sheet title="Add to calendar" unsaved={false} onClose={onClose}>
      {!url && <><p>Your days go in your own calendar, and change there when the plan does.</p>
        <Btn kind="main" onClick={() => act("PUT", "/calendar", { on: true })}>Make my calendar link</Btn></>}
      {url && <>
        <p>Pick your calendar. It checks for changes by itself, sometimes only once a day.</p>
        <ul className="rows">
          <li><LineLink href={feed!} name="Apple Calendar" note="On an iPhone, iPad or Mac" /></li>
          <li><LineLink href={`https://calendar.google.com/calendar/render?cid=${encodeURIComponent(feed!)}`} name="Google Calendar" note="Opens in your browser" /></li>
          <li className="line"><span className="grow"><b>Another calendar</b><span className="soft link">{url}</span></span><Btn kind="small" onClick={copy}>Copy</Btn></li>
        </ul>
        <p className="hint">Anyone with this link can see your days, so keep it to yourself. It has no door codes or confirmation numbers.</p>
        <Btn kind="ghost" onClick={() => act("PUT", "/calendar", { on: false }, "The link is turned off")}>Turn this link off</Btn>
      </>}
      {/* The iPhone shows an app the days in the file, with no way to add them. The link above adds them there. */}
      {!inApp && <><p>Or add your days as they are now. They won't change with the plan.</p>
        <a className="btn" href={`/api/trips/${trip.id}/calendar.ics`} download>Download the days</a></>}
    </Sheet>
  );
}
