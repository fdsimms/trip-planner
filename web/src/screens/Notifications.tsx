import { useEffect, useState } from "react";
import { KIND_WORDS, PUSH_KINDS, type PushKind } from "../../../shared/notify.ts";
import { APP_NAME } from "../../../shared/app.ts";
import type { TripView } from "../../../shared/types.ts";
import { api } from "../api.ts";
import { go, useTrip } from "../ctx.ts";
import { askApple, appNotifies, inApp } from "../phone.ts";
import { forgetPush, isApple, pushState, thisOne, turnOnPush } from "../push.ts";
import { Btn, Head, Icon, Sheet } from "../ui.tsx";
import { EmailOffer } from "./Email.tsx";

const ABOUT = "Such as a new place to look at, a job, or a change to today's plan.";

/** Turning them on from a button. `steps` is an iPhone's browser, which has to be on the Home Screen first. */
function useTurnOn() {
  const { trip, take, say } = useTrip();
  const [steps, setSteps] = useState(false);
  const turnOn = async () => {
    if (pushState(trip) === "home") return setSteps(true);
    try {
      const t = await turnOnPush(trip);
      if (t === "blocked") go(`/t/${trip.id}/notifications`);
      else if (t) { take(t); say("Notifications are on"); }
    } catch (e) { say((e as Error).message, true); }
  };
  return { turnOn, steps: steps && <HomeScreen onClose={() => setSteps(false)} /> };
}

const PUT_OFF = "no-notifications";
const wasPutOff = () => { try { return localStorage.getItem(PUT_OFF) === "1"; } catch { return false; } };
/** On Home, once, for everyone who can turn them on here (the owner's choice, 31 December 2026, over asking after they've answered about a place or been given
 *  a job). The offer to add an email waits until this one is gone. */
export function Offers() {
  const { trip } = useTrip();
  const [gone, setGone] = useState(wasPutOff), { turnOn, steps } = useTurnOn();
  if (gone || !["off", "home"].includes(pushState(trip))) return <EmailOffer />;
  return (
    <section className="note"><b>Hear when something needs you</b><p>{ABOUT}</p>
      <div className="row"><Btn kind="small dark" onClick={turnOn}>Turn on notifications</Btn><Btn kind="small ghost" onClick={() => { setGone(true); try { localStorage.setItem(PUT_OFF, "1"); } catch { /* It's gone until the page is opened again. */ } }}>Not now</Btn></div>
      {steps}
    </section>
  );
}

function HomeScreen({ onClose }: { onClose: () => void }) {
  const { trip, me } = useTrip();
  return (
    <Sheet title={`Put ${APP_NAME} on your Home Screen first`} unsaved={false} onClose={onClose}>
      <p>On an iPhone, a website can only send notifications from the Home Screen.</p>
      <ol className="steps">
        <li><span className="grow"><b>Tap Share in Safari</b><span className="soft">On newer iPhones it's behind the three dots.</span></span><Icon name="share" /></li>
        <li><span className="grow"><b>Tap Add to Home Screen</b><span className="soft">You may have to scroll down to it.</span></span></li>
        <li><span className="grow"><b>Open {APP_NAME} from its new icon</b><span className="soft">It may ask for your email the first time.</span></span></li>
        <li><span className="grow"><b>Turn on notifications there</b><span className="soft">The same card is on Home.</span></span></li>
      </ol>
      {!me.email && <div className="note"><b>You haven't added your email</b><p>You may need it for step 3.</p><div className="row"><a className="btn small dark" href={`#/t/${trip.id}/email`}>Add your email</a></div></div>}
    </Sheet>
  );
}

/** Under More, then You: which kinds this phone or computer gets (the owner's choice, 31 December 2026, over only on or off). */
export function Notifications() {
  const { trip, planner, act, take, say } = useTrip();
  const { turnOn, steps } = useTurnOn(), state = pushState(trip);
  // Only iOS knows whether they were turned off in its own Settings, so the app has to ask it, and again when they come back from there.
  const [denied, setDenied] = useState(false);
  useEffect(() => {
    if (!inApp || !appNotifies) return;
    const look = () => { if (document.visibilityState === "visible") void askApple(false).then((s) => setDenied(s.why === "blocked")); };
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);
  const off = new Set(trip.push?.off);
  const flip = (kind: PushKind) => act("PATCH", "/push", { kind, on: off.has(kind) });
  const tryOne = async () => { try { take(await api<TripView>("POST", `/trips/${trip.id}/push/try`, {})); say("Sent. It can take a few seconds."); } catch (e) { say((e as Error).message, true); } };
  return (
    <>
      <Head title="Notifications" back={`#/t/${trip.id}/you`} />
      <div className="stack narrow">
        {denied || state === "blocked" ? <Blocked />
          : state === "on" ? <>
            <p className="note good"><b>On for this {thisOne()}</b></p>
            <ul className="rows">{PUSH_KINDS.filter((k) => k !== "planner" || planner).map((k) => (
              <li key={k}><button type="button" className="line" role="checkbox" aria-checked={!off.has(k)} onClick={() => flip(k)}><span className={`check ${off.has(k) ? "" : "on"}`}>{!off.has(k) && <Icon name="check" size={20} />}</span>
                <span className="grow"><b>{KIND_WORDS[k].name}</b><span className="soft">{KIND_WORDS[k].about}</span></span></button></li>
            ))}</ul>
            <div className="row"><Btn onClick={tryOne}>Send me one to try it</Btn><Btn kind="ghost" onClick={async () => { if (await act("DELETE", "/push", undefined, `Off on this ${thisOne()}`)) await forgetPush().catch(() => {}); }}>Turn off on this {thisOne()}</Btn></div>
          </>
          : state === "off" || state === "home" ? <><p>Hear when something needs you. {ABOUT}</p><Btn kind="main" onClick={turnOn}>Turn on notifications</Btn></>
          : state === "update" ? <p>This version of the app can't get notifications. Update {APP_NAME}, then open this page again.</p>
          : state === "notInApp" ? <p>Notifications don't work in the iPhone app yet. You can get them from the website: open {location.host} in Safari, and this page there says how.</p>
          : state === "oldPhone" ? <p>Notifications need iOS 16.4 or later. Open your phone's Settings, then General, then Software Update.</p>
          : state === "cant" ? <p>This browser can't get notifications. Try Chrome, Edge, Firefox or Safari.</p>
          : <p>Notifications aren't set up here.</p>}
        {steps}
      </div>
    </>
  );
}

const Blocked = () => (inApp || isApple
  ? <div className="note off"><p><b>Your phone is blocking them</b></p><p>Open your phone's Settings, then Notifications, then {APP_NAME}, and turn on Allow Notifications.</p></div>
  : <div className="note off"><p><b>Your browser is blocking them</b></p><p>Press the icon beside this site's address at the top, and allow notifications. Then open this page again.</p></div>);
