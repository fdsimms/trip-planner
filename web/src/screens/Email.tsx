import { useState } from "react";
import { useTrip } from "../ctx.ts";
import { api } from "../api.ts";
import type { TripView } from "../../../shared/types.ts";
import { Btn, Choice, Head } from "../ui.tsx";
import { SignInSteps, signOut } from "../SignIn.tsx";

/** Under More, then You: the email that gets you back in, added by someone who came in with a link. */
export function Email() {
  const { trip, me, take, say, act } = useTrip();
  const [changing, setChanging] = useState(false);
  const done = async () => { take(await api<TripView>("GET", `/trips/${trip.id}`)); setChanging(false); say("You're signed in"); };
  const others = !me.planner && "The people planning the trip can see it, and nobody else.";
  return (
    <>
      <Head title="Your email" back={`#/t/${trip.id}/you`} />
      <div className="stack narrow">
        {!me.email ? <><p>Add it to open your trips on any phone or computer, without your link. You can start trips of your own, too.{others && ` ${others}`}</p><SignInSteps trip={trip.id} done={done} /></>
          : !trip.signedIn ? <><p>Your trips are kept under <b>{me.email}</b>. You opened this one with a link. Sign in to see the others here too.</p><SignInSteps trip={trip.id} start={me.email} done={done} /></>
          : changing ? <><p>Your trips move to the new address once you've typed the code we send it.</p><SignInSteps key="new" trip={trip.id} done={done} /><Btn kind="ghost" onClick={() => setChanging(false)}>Keep {me.email}</Btn></>
          : <>
            <p className="note good"><b>{me.email}</b></p>
            <p>To open your trips on another phone or computer, go to {location.host} and type this address.{others && ` ${others}`}</p>
            <div className="row"><Btn onClick={() => setChanging(true)}>Use another email</Btn><Btn onClick={() => signOut().catch((e: Error) => say(e.message, true))}>Sign out here</Btn></div>
          </>}
        {me.email && trip.daily !== undefined && <Daily />}
        {me.planner && <Alerts />}
      </div>
    </>
  );
}

/** On to start with, for whoever has an email and no notifications (the owner's choice, 31 December 2026, over no email). */
function Daily() {
  const { trip, me, act } = useTrip();
  return (
    <div className="field">
      <Choice label="Email me when something needs me" value={trip.daily ? "yes" : "no"} options={[["yes", "Yes"], ["no", "No"]]} onChange={(v) => act("PATCH", `/people/${me.id}`, { daily: v === "yes" }, "Saved")} />
      <p className="soft">One email a day at most. You won't get it while notifications are on.</p>
    </div>
  );
}

/** A planner's emails about this trip: about places, and about who isn't coming anymore. One switch for both (the owner's choice, 30 December 2026). */
function Alerts() {
  const { trip, me, act } = useTrip();
  if (!me.email) return <p className="soft">With an email added, you'll also hear when part of a place doesn't work for someone, or someone isn't coming anymore.</p>;
  return <Choice label="Email me when a place doesn't work for someone, or someone isn't coming anymore" value={trip.alerts ? "yes" : "no"} options={[["yes", "Yes"], ["no", "No"]]} onChange={(v) => act("PATCH", `/people/${me.id}`, { alerts: v === "yes" }, "Saved")} />;
}

const PUT_OFF = "no-email-yet";
const wasPutOff = () => { try { return localStorage.getItem(PUT_OFF) === "1"; } catch { return false; } };
/** On Home, once, for someone who only has their link. It's an offer, so it never counts as something waiting for them. */
export function EmailOffer() {
  const { trip, me } = useTrip();
  const [gone, setGone] = useState(wasPutOff);
  if (me.email || gone) return null;
  return (
    <section className="note"><b>Get back in from any phone</b><p>Add your email, and you won't have to look for your link again.</p>
      <div className="row"><a className="btn small dark" href={`#/t/${trip.id}/email`}>Add your email</a><Btn kind="small ghost" onClick={() => { setGone(true); try { localStorage.setItem(PUT_OFF, "1"); } catch { /* It's gone until the page is opened again. */ } }}>Not now</Btn></div>
    </section>
  );
}
