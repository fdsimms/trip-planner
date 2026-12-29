import { useEffect, useState } from "react";
import type { TripCard } from "../../../shared/types.ts";
import { rangeText } from "../../../shared/dates.ts";
import { APP_NAME } from "../../../shared/app.ts";
import { api } from "../api.ts";
import { go } from "../ctx.ts";
import { Btn, Field, Icon, Nothing } from "../ui.tsx";
import { Face, Harbor } from "../art.tsx";
import { Loading } from "../App.tsx";

const ROW = [0, 1, 2, 3, 4, 5].map((color) => ({ id: String(color), name: "", color, planner: false, joined: true, ready: color % 2 === 0, wants: null }));

/** Without a link: the trips this browser has opened, or a new one. */
export function Front() {
  const [got, setGot] = useState<{ trips: TripCard[]; needsCode: boolean } | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { api<{ trips: TripCard[]; needsCode: boolean }>("GET", "/trips").then(setGot, (e: Error) => setError(e.message)); }, []);
  if (error) return <main className="page"><Nothing title="Couldn't open your trips"><p>{error}</p></Nothing></main>;
  if (!got) return <Loading />;
  if (starting) return <Start needsCode={got.needsCode} />;
  return (
    <main className="page front">
      <Harbor people={ROW} />
      <div className="stack">
        <div><h1>{got.trips.length ? "Your trips" : APP_NAME}</h1>{!got.trips.length && <p>Plan a trip together. Were you sent a link? Open it to see your trip.</p>}</div>
        {got.trips.length > 0 && <ul className="rows">{got.trips.map((t) => <li key={t.id}><a className="line" href={`#/t/${t.id}`}><span className="grow"><b>{t.title}</b><span className="soft">{rangeText(t.startsOn, t.endsOn)}</span></span><Icon name="next" /></a></li>)}</ul>}
        <Btn kind={got.trips.length ? "" : "main"} onClick={() => setStarting(true)}>Start a new trip</Btn>
      </div>
    </main>
  );
}

function Start({ needsCode }: { needsCode: boolean }) {
  const [f, setF] = useState({ title: "", startsOn: "", endsOn: "", name: "", others: "", code: "" });
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const start = async () => {
    setError("");
    try {
      const others = f.others.split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
      go(`/t/${(await api<{ id: string }>("POST", "/trips", { ...f, others })).id}`);
    } catch (e) { setError((e as Error).message); }
  };
  return (
    <main className="page narrow"><div className="stack">
      <h1>Start a trip</h1>
      <Field label="Where are you going?" value={f.title} onChange={set("title")} placeholder="e.g. Nova Scotia" />
      <div className="two"><Field label="First day" type="date" value={f.startsOn} onChange={set("startsOn")} /><Field label="Last day" type="date" min={f.startsOn} value={f.endsOn} onChange={set("endsOn")} /></div>
      <Field label="Your name" value={f.name} onChange={set("name")} placeholder="e.g. Robin" />
      <Field label="Who else is coming?" area optional value={f.others} onChange={set("others")} placeholder={"e.g. Pat\nLee"} hint="One name on each line. You can add more later." />
      {needsCode && <Field label="Code for starting trips" value={f.code} onChange={set("code")} hint="It keeps strangers from using this server. It's the START_CODE it was set up with." />}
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
  const [got, setGot] = useState<{ title: string; startsOn: string; endsOn: string; people: { id: string; name: string; color: number }[] } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<NonNullable<typeof got>>("POST", "/group", { token }).then(setGot, (e: Error) => setError(e.message)); }, [token]);
  if (error && !got) return <main className="page"><Nothing title="Couldn't open the trip"><p>{error}</p></Nothing></main>;
  if (!got) return <Loading />;
  const join = async (personId: string) => {
    try { const { id } = await api<{ id: string }>("POST", "/join", { token, personId }); location.replace(`#/t/${id}`); } catch (e) { setError((e as Error).message); }
  };
  return (
    <main className="page front">
      <Harbor people={got.people.map((p) => ({ ...p, planner: false, joined: true, ready: false, wants: null }))} />
      <div className="stack">
        <div><h1>{got.title}</h1><p className="soft">{rangeText(got.startsOn, got.endsOn)}</p></div>
        <h2>Which one is you?</h2>
        {error && <p className="note off" role="alert">{error}</p>}
        <div className="who">{got.people.map((p) => <Btn key={p.id} onClick={() => join(p.id)}><Face person={{ color: p.color, ready: true }} size={44} />{p.name}</Btn>)}</div>
        {!got.people.length && <p>Nobody has been added yet. Ask whoever is planning the trip.</p>}
      </div>
    </main>
  );
}
