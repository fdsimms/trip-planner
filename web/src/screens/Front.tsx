import { useEffect, useState } from "react";
import type { Front as FrontView } from "../../../shared/types.ts";
import { APP_NAME } from "../../../shared/app.ts";
import { api } from "../api.ts";
import { datesText, go } from "../ctx.ts";
import { Btn, Choice, Field, Icon, Nothing } from "../ui.tsx";
import { Face, Harbor } from "../art.tsx";
import { SignInSteps, signOut } from "../SignIn.tsx";
import { Loading } from "../App.tsx";

const ROW = [0, 1, 2, 3, 4, 5].map((color) => ({ id: String(color), name: "", color, planner: false, joined: true, ready: color % 2 === 0, wants: null, email: null }));

/** Without a link: signing in, then your trips, or a new one. */
export function Front() {
  const [got, setGot] = useState<FrontView | null>(null);
  const [starting, setStarting] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState("");
  const load = () => api<FrontView>("GET", "/trips").then(setGot, (e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);
  if (error) return <main className="page"><Nothing title="Couldn't open your trips"><p>{error}</p></Nothing></main>;
  if (!got) return <Loading />;
  const { trips, email } = got;
  const needsEmail = got.asks && !email;
  if (starting && !needsEmail) return <Start name={trips[0]?.name ?? ""} />;
  if (starting || signingIn) return (
    <main className="page narrow"><div className="stack">
      <div className="stack tight"><h1>{starting ? "First, your email" : "Sign in"}</h1>{trips.length > 0 && <p>The {trips.length === 1 ? "trip" : "trips"} you've opened here will be kept under it, so you can open them on any phone or computer.</p>}</div>
      <SignInSteps done={async () => { await load(); setSigningIn(false); }} />
      <Btn kind="ghost" onClick={() => { setStarting(false); setSigningIn(false); }}>Cancel</Btn>
    </div></main>
  );
  return (
    <main className="page front">
      <Harbor people={ROW} />
      <div className="stack">
        <div><h1>{trips.length || email ? "Your trips" : APP_NAME}</h1>{!trips.length && !email && <p>Plan a trip together.</p>}</div>
        {trips.length > 0 && <ul className="rows">{trips.map((t) => <li key={t.id}><a className="line" href={`#/t/${t.id}`}><span className="grow"><b>{t.title}</b><span className="soft">{datesText(t)}</span></span><Icon name="next" /></a></li>)}</ul>}
        {!trips.length && email && <p>None yet. If somebody sent you a link to one, open it here.</p>}
        {!trips.length && needsEmail
          ? <><SignInSteps done={async (id) => { if (id) go(`/t/${id}`); else await load(); }} /><p className="soft">Did somebody send you a link to a trip? Open that instead. It works without signing in.</p></>
          : <Btn kind={trips.length ? "" : "main"} onClick={() => setStarting(true)}>Start a new trip</Btn>}
        {email ? <div className="line"><span className="grow">Signed in as <b>{email}</b></span><Btn kind="small" onClick={() => signOut().catch((e: Error) => setError(e.message))}>Sign out</Btn></div>
          : (trips.length > 0 || !needsEmail) && <Btn kind="ghost" onClick={() => setSigningIn(true)}>{trips.length ? "Sign in to see your other trips" : "Sign in"}</Btn>}
      </div>
    </main>
  );
}

/** The link in an email. */
export function SignInLink({ token }: { token: string }) {
  const [error, setError] = useState("");
  useEffect(() => { api<{ id: string | null }>("POST", "/sign-in/link", { token }).then(({ id }) => location.replace(id ? `#/t/${id}` : "#/"), (e: Error) => setError(e.message)); }, [token]);
  return error ? <main className="page"><Nothing title="Couldn't sign you in"><p>{error}</p><a className="btn" href="#/">Sign in</a></Nothing></main> : <Loading />;
}

function Start({ name }: { name: string }) {
  const [f, setF] = useState({ title: "", startsOn: "", endsOn: "", name, others: "" });
  const [known, setKnown] = useState<boolean | undefined>();
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const start = async () => {
    setError("");
    try {
      const others = f.others.split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
      if (known == null) return setError("Say whether you know the dates.");
      if (known && (!f.startsOn || !f.endsOn)) return setError("Pick the first and last day.");
      const { id } = await api<{ id: string }>("POST", "/trips", { ...f, ...(known ? {} : { startsOn: "", endsOn: "" }), others });
      go(`/t/${id}${known ? "" : "/dates"}`);
    } catch (e) { setError((e as Error).message); }
  };
  return (
    <main className="page narrow"><div className="stack">
      <h1>Start a trip</h1>
      <Field label="Where are you going?" value={f.title} onChange={set("title")} placeholder="e.g. Nova Scotia" />
      <Choice label="Do you know the dates?" value={known === undefined ? undefined : known ? "yes" : "no"} options={[["yes", "Yes"], ["no", "Not yet"]]} onChange={(v) => setKnown(v === "yes")} />
      {known === false && <p className="hint">You can ask everyone which dates work for them next.</p>}
      {known && <div className="two"><Field label="First day" type="date" value={f.startsOn} onChange={set("startsOn")} /><Field label="Last day" type="date" min={f.startsOn} value={f.endsOn} onChange={set("endsOn")} /></div>}
      <Field label="Your name" value={f.name} onChange={set("name")} placeholder="e.g. Robin" />
      <Field label="Who else is coming?" area optional value={f.others} onChange={set("others")} placeholder={"e.g. Pat\nLee"} hint="One name on each line. You can add more later." />
      {error && <p className="note off" role="alert">{error}</p>}
      <Btn kind="main" onClick={start}>Start the trip</Btn>
      <a className="btn ghost" href="#/" onClick={() => location.reload()}>Cancel</a>
    </div></main>
  );
}

/** Someone's own link. It signs them in, then leaves the address, so it isn't sitting there to be copied. */
export function Personal({ token }: { token: string }) {
  const [error, setError] = useState("");
  useEffect(() => { api<{ id: string }>("POST", "/enter", { token }).then(({ id }) => location.replace(`#/t/${id}`), (e: Error) => setError(e.message)); }, [token]);
  return error ? <main className="page"><Nothing title="Couldn't open your trip"><p>{error}</p><a className="btn" href="#/">Go to the start</a></Nothing></main> : <Loading />;
}

/** The link for a group text: which of these are you? */
export function Group({ token }: { token: string }) {
  const [got, setGot] = useState<{ title: string; startsOn: string | null; endsOn: string | null; people: { id: string; name: string; color: number }[] } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<NonNullable<typeof got>>("POST", "/group", { token }).then(setGot, (e: Error) => setError(e.message)); }, [token]);
  if (error && !got) return <main className="page"><Nothing title="Couldn't open the trip"><p>{error}</p></Nothing></main>;
  if (!got) return <Loading />;
  const join = async (personId: string) => {
    try { const { id } = await api<{ id: string }>("POST", "/join", { token, personId }); location.replace(`#/t/${id}`); } catch (e) { setError((e as Error).message); }
  };
  return (
    <main className="page front">
      <Harbor people={got.people.map((p) => ({ ...p, planner: false, joined: true, ready: false, wants: null, email: null }))} />
      <div className="stack">
        <div><h1>{got.title}</h1><p className="soft">{datesText(got)}</p></div>
        <h2>Which one is you?</h2>
        {error && <p className="note off" role="alert">{error}</p>}
        <div className="who">{got.people.map((p) => <Btn key={p.id} onClick={() => join(p.id)}><Face person={{ color: p.color, ready: true }} size={44} />{p.name}</Btn>)}</div>
        {!got.people.length && <p>Nobody has been added yet. Ask whoever is planning the trip.</p>}
      </div>
    </main>
  );
}
