import { useState } from "react";
import type { Front as FrontView, Scene, TripCard } from "../../../shared/types.ts";
import { api } from "../api.ts";
import { datesText, go, names } from "../ctx.ts";
import { Btn, Choice, Field, Icon, Nothing } from "../ui.tsx";
import { Banner, Face } from "../art.tsx";
import { Logo, TopBar } from "../Logo.tsx";
import { ScenePicker } from "../ScenePicker.tsx";
import { SignInSteps, signOut } from "../SignIn.tsx";
import { Loading } from "../App.tsx";
import { type Opened, type Opening, openTrip, orKept, useOpening } from "../links.ts";

/** Without a link: signing in, then your trips, or a new one. */
export function Front() {
  const [got, setGot] = useState<FrontView | null>(null);
  const [starting, setStarting] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const opening = useOpening(() => api<FrontView>("GET", "/trips").then(setGot), "");
  const [stuck, setStuck] = useState("");
  if (opening.error) return <CouldNot title="Couldn't open your trips" opening={opening} />;
  if (!got) return <Loading />;
  const { trips, email } = got;
  const needsEmail = got.asks && !email;
  if (starting && !needsEmail) return <Start name={trips[0]?.name ?? ""} />;
  if (starting || signingIn) return (
    <><TopBar /><main className="page narrow"><div className="stack">
      <div className="stack tight"><h1>{starting ? "First, your email" : "Sign in"}</h1>{trips.length > 0 && <p>The {trips.length === 1 ? "trip" : "trips"} you've opened here will be kept under it, so you can open them on any phone or computer.</p>}</div>
      <SignInSteps done={async () => { await opening.again(); setSigningIn(false); }} />
      <Btn kind="ghost" onClick={() => { setStarting(false); setSigningIn(false); }}>Cancel</Btn>
    </div></main></>
  );
  return (
    <main className="page front">
      <Banner />
      <div className="stack">
        <div className="stack tight"><Logo />{trips.length || email ? <h2>Your trips</h2> : <><p>Plan a trip together.</p><p>Agree on the dates and a place to stay, plan each day, and split what it costs. Everyone else joins from a link, with no account.</p></>}</div>
        {trips.length > 0 && <ul className="rows">{trips.map((t) => <li key={t.id}><a className="line" href={`#/t/${t.id}`}><span className="grow trip"><span className="grow"><b>{t.title}</b><span className="soft">{datesText(t)}</span>{t.off && <span className="soft">You're not coming</span>}</span>{t.people && <Going people={t.people} />}</span><Icon name="next" /></a></li>)}</ul>}
        {!trips.length && email && <p>None yet. If somebody sent you a link to one, open it here.</p>}
        {!trips.length && needsEmail
          ? <><SignInSteps done={async (id) => { if (id) go(`/t/${id}`); else await opening.again(); }} /><p className="soft">Do you have a link to a trip? Open it instead. You don't need to sign in.</p></>
          : <Btn kind={trips.length ? "" : "main"} onClick={() => setStarting(true)}>Start a new trip</Btn>}
        {stuck && <p className="note off" role="alert">{stuck}</p>}
        {email ? <div className="line"><span className="grow">Signed in as <b>{email}</b></span><Btn kind="small" onClick={() => signOut().catch((e: Error) => setStuck(e.message))}>Sign out</Btn></div>
          : (trips.length > 0 || !needsEmail) && <Btn kind="ghost" onClick={() => setSigningIn(true)}>{trips.length ? "Sign in to see your other trips" : "Sign in"}</Btn>}
      </div>
    </main>
  );
}

// How many circles fit beside a trip's name. With more people, the last one says how many are left.
const FACES = 4;
function Going({ people }: { people: NonNullable<TripCard["people"]> }) {
  const shown = people.length > FACES ? people.slice(0, FACES - 1) : people;
  return (
    <span className="going" role="img" aria-label={names(people.map((p) => p.name))}>
      {shown.map((p) => <Face key={p.id} person={p} size={28} />)}
      {people.length > shown.length && <i>+{people.length - shown.length}</i>}
    </span>
  );
}

/** The link in an email. */
export function SignInLink({ token }: { token: string }) {
  const opening = useOpening(async () => { const { id } = await api<{ id: string | null }>("POST", "/sign-in/link", { token }); location.replace(id ? `#/t/${id}` : "#/"); }, token);
  return opening.error ? <CouldNot title="Couldn't sign you in" opening={opening} start="Sign in" /> : <Loading />;
}

function Start({ name }: { name: string }) {
  const [scene, setScene] = useState<Scene>("harbor");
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
      const { id } = await api<{ id: string }>("POST", "/trips", { ...f, scene, ...(known ? {} : { startsOn: "", endsOn: "" }), others });
      go(`/t/${id}${known ? "" : "/dates"}`);
    } catch (e) { setError((e as Error).message); }
  };
  return (
    <><TopBar /><main className="page narrow"><div className="stack">
      <h1>Start a trip</h1>
      <Field label="Where are you going?" value={f.title} onChange={set("title")} placeholder="e.g. Nova Scotia" />
      <ScenePicker value={scene} onChange={setScene} />
      <Choice label="Do you know the dates?" value={known === undefined ? undefined : known ? "yes" : "no"} options={[["yes", "Yes"], ["no", "Not yet"]]} onChange={(v) => setKnown(v === "yes")} />
      {known === false && <p className="hint">You can ask everyone which dates work for them next.</p>}
      {known && <div className="two"><Field label="First day" type="date" value={f.startsOn} onChange={set("startsOn")} /><Field label="Last day" type="date" min={f.startsOn} value={f.endsOn} onChange={set("endsOn")} /></div>}
      <Field label="Your name" value={f.name} onChange={set("name")} placeholder="e.g. Robin" />
      <Field label="Who else is coming?" area optional value={f.others} onChange={set("others")} placeholder={"e.g. Pat\nLee"} hint="One name on each line. You can add more later." />
      {error && <p className="note off" role="alert">{error}</p>}
      <Btn kind="main" onClick={start}>Start the trip</Btn>
      <a className="btn ghost" href="#/" onClick={() => location.reload()}>Cancel</a>
    </div></main></>
  );
}

const CouldNot = ({ title, opening: { error, lost, again }, start }: { title: string; opening: Opening; /** What the way to the start is called, from anywhere else. */ start?: string }) => (
  <main className="page"><Nothing title={title}><p>{error}</p>{lost && <Btn onClick={again}>Try again</Btn>}{start && <a className={`btn ${lost ? "ghost" : ""}`} href="#/">{start}</a>}</Nothing></main>
);

/** Someone's own link. It signs them in, then leaves the address, so it isn't sitting there to be copied. */
export function Personal({ token }: { token: string }) {
  const opening = useOpening(() => orKept(token, async (wait) => openTrip(token, await api<Opened>("POST", "/enter", { token }, wait))), token);
  return opening.error ? <CouldNot title="Couldn't open your trip" opening={opening} start="Go to the start" /> : <Loading />;
}

/** The link for a group text: which of these are you? */
export function Group({ token }: { token: string }) {
  const [got, setGot] = useState<{ opened?: Opened; title: string; scene: Scene; startsOn: string | null; endsOn: string | null; people: { id: string; name: string; color: number }[] } | null>(null);
  const [error, setError] = useState("");
  const opening = useOpening(() => orKept(token, async (wait) => {
    const g = await api<NonNullable<typeof got>>("POST", "/group", { token }, wait);
    if (g.opened) await openTrip(token, g.opened); else setGot(g);
  }), token);
  if (opening.error && !got) return <CouldNot title="Couldn't open the trip" opening={opening} />;
  if (!got) return <Loading />;
  const join = async (personId: string) => {
    try { await openTrip(token, await api<Opened>("POST", "/join", { token, personId })); } catch (e) { setError((e as Error).message); }
  };
  return (
    <><TopBar />
    <main className="page front">
      <Banner scene={got.scene} />
      <div className="stack">
        <div><h1>{got.title}</h1><p className="soft">{datesText(got)}</p></div>
        <h2>Which one is you?</h2>
        {error && <p className="note off" role="alert">{error}</p>}
        <div className="who">{got.people.map((p) => <Btn key={p.id} onClick={() => join(p.id)}><Face person={p} size={44} />{p.name}</Btn>)}</div>
        {got.people.length > 0 && <p className="soft">Helping to plan it? Your name isn't here, because planners open their own link. Ask another planner to send you yours.</p>}
        {!got.people.length && <p>Nobody has been added yet. Ask whoever is planning the trip.</p>}
      </div>
    </main></>
  );
}
