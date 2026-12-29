import { TopBar } from "../Logo.tsx";
import { useCallback, useEffect, useState } from "react";
import type { Connection, TripCard } from "../../../shared/types.ts";
import { APP_NAME } from "../../../shared/app.ts";
import { dayKey, dayText } from "../../../shared/dates.ts";
import { api } from "../api.ts";
import { send, useTrip } from "../ctx.ts";
import { Btn, Field, Head, Nothing, Remove } from "../ui.tsx";
import { SignInSteps } from "../SignIn.tsx";
import { Loading } from "../App.tsx";

interface Asking { name: string; host: string; /** dundundun, which only reads and writes what you have to do. */ tasks: boolean; trips: TripCard[]; /** Signed in, so it gets trips they join later. */ later: boolean }

/** Where Claude sends someone who's connecting it. Allow or Cancel goes back to Claude, which hears the answer. */
export function Connect({ search }: { search: string }) {
  const [asking, setAsking] = useState<Asking | null>(null);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const query = Object.fromEntries(new URLSearchParams(search));
  const load = useCallback(() => api<Asking>("POST", "/connect", { query: Object.fromEntries(new URLSearchParams(search)) }).then(setAsking, (e: Error) => setError(e.message)), [search]);
  useEffect(() => { void load(); }, [load]);
  const answer = async (allow: boolean) => {
    setError("");
    try { location.href = (await api<{ redirect: string }>("POST", "/connect/answer", { query, allow })).redirect; } catch (e) { setError((e as Error).message); }
  };
  const enter = async () => {
    setError("");
    const token = /#\/p\/([\w-]+)/.exec(link)?.[1];
    if (!token) return setError("That isn't your own link. It has #/p/ in it.");
    try { await api("POST", "/enter", { token }); await load(); } catch (e) { setError((e as Error).message); }
  };
  if (!asking) return error ? <main className="page"><Nothing title="Couldn't connect"><p>{error}</p><a className="btn" href="#/">Go to the start</a></Nothing></main> : <Loading />;
  const { trips } = asking;
  return (
    <><TopBar />
    <main className="page narrow"><div className="stack">
      <h1>Let {asking.name} use {trips.length === 1 ? "your trip" : trips.length ? "your trips" : APP_NAME}?</h1>
      {!trips.length ? <>
        {signedIn ? <p className="note off">You're signed in, but you aren't on a trip yet.</p> : <><p>First, say who you are.</p><SignInSteps done={async () => { await load(); setSignedIn(true); }} /></>}
        <p>Or paste the link you were sent.</p>
        <Field label="Your own link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="e.g. https://.../#/p/..." />
        {error && <p className="note off" role="alert">{error}</p>}
        <Btn disabled={!link.trim()} onClick={enter}>Use this link</Btn>
      </> : <>
        <ul className="rows">{trips.map((t) => <li key={t.id} className="line"><span className="grow"><b>{t.title}</b><span className="soft">You're {t.name}</span></span></li>)}</ul>
        {asking.tasks ? <ul className="plain">
          <li>It gets what you have to do on a trip, such as things to book, and checks them off.</li>
          <li>The tasks you keep in that trip's project show up here, where only you can see them.</li>
          <li>{asking.later ? "It can use trips you join later, too." : "You aren't signed in, so it won't get trips you start later. To change that, sign in with your email (under More, tap your initial), then connect again."}</li>
        </ul> : <ul className="plain">
          {asking.later && <li>It can use trips you join later, too.</li>}
          <li>It can see what you can, addresses and door codes too.</li>
          <li>It can change what you can: the plan, places to stay, lists and costs.</li>
          <li>It can't answer about a place to stay for anyone, or show one to everyone.</li>
          <li>It never gets anyone's link.</li>
        </ul>}
        <p className="soft">You'll go back to {asking.tasks ? "dundundun" : asking.host}. To disconnect it later, open More, tap your initial, then Use it from Claude.</p>
        {error && <p className="note off" role="alert">{error}</p>}
        <Btn kind="main" onClick={() => answer(true)}>Allow</Btn>
      </>}
      <Btn kind="ghost" onClick={() => answer(false)}>Cancel</Btn>
    </div></main></>
  );
}

/** More, You, Use it from Claude: the address to add there, and what's connected. */
export function Claude() {
  const { trip, say } = useTrip();
  const [list, setList] = useState<Connection[] | null>(null);
  const [error, setError] = useState("");
  const T = `/trips/${trip.id}/connections`;
  useEffect(() => { api<Connection[]>("GET", T).then(setList, (e: Error) => setError(e.message)); }, [T]);
  const address = `${location.origin}/mcp`;
  return (
    <>
      <Head title="Use it from Claude" back={`#/t/${trip.id}/you`} />
      <div className="stack narrow">
        <p>Ask Claude to add a flight from its confirmation email, fill in a place to stay from its listing, or tell you what's left to do.</p>
        <section className="stack tight"><h2>Connect it</h2>
          <ol className="plain"><li>In Claude, open Settings, then Connectors, and choose "Add custom connector".</li><li>Paste this address.</li><li>Press Allow when it brings you back here.</li></ol>
          <p className="address">{address}</p>
          <Btn onClick={() => send(address, say)}>Copy the address</Btn>
        </section>
        {error && <p className="note off" role="alert">{error}</p>}
        {!!list?.length && <section className="stack tight"><h2>Connected</h2><ul className="rows">{list.map((c) => <li key={c.id} className="stack tight"><div><b>{c.name}</b><span className="soft block">{c.lastUsedAt ? `Last used ${dayText(dayKey(new Date(c.lastUsedAt)))}` : "Not used so far"}</span></div>
          <Remove label={`Disconnect ${c.name}`} sure={`${c.name} won't be able to see or change any of your trips until you connect it again.`} onRemove={async () => { try { setList(await api<Connection[]>("DELETE", `${T}/${c.id}`)); say("Disconnected"); } catch (e) { say((e as Error).message, true); } }} /></li>)}</ul></section>}
      </div>
    </>
  );
}
