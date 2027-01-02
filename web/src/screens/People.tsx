import { settled } from "../settled.ts";
import { Pets } from "./Pets.tsx";
import { useState } from "react";
import { dayKey, dayText } from "../../../shared/dates.ts";
import type { Person, Wants } from "../../../shared/types.ts";
import { TheirDays, daysText } from "../TheirDays.tsx";
import { go, nameOf, send, useTrip } from "../ctx.ts";
import { startLooking } from "../looking.ts";
import { Btn, Choice, Field, Head, Icon, Remove, Sheet } from "../ui.tsx";
import { Face, PAINT_NAMES, PAINTS } from "../art.tsx";
import { CallOrText, EVERYONE_SEES, NumberField, PlaceNumber } from "../Calling.tsx";
import { RemindSheet } from "../Remind.tsx";
import { toAnswer, waitingOn, workCount, workLeft } from "../../../shared/remind.ts";
import { usesApp } from "../../../shared/asked.ts";
import { USES_APP } from "../../../shared/types.ts";
import { money } from "../../../shared/parts.ts";
import { maxOf } from "../../../shared/spend.ts";
import { saidText } from "../../../shared/spending.ts";
import { Ballot } from "../Answers.tsx";
import { newAbout, useSawNews } from "../NewNews.tsx";
import { THEIR_SHOWER, WANTS_TEXT } from "./WantsPage.tsx";
import { differsText, onlyDifferent } from "../../../shared/wants.ts";

const sentOn = (at: string) => dayText(dayKey(new Date(at)));
export const linkFor = (token: string) => `${location.origin}/#/p/${token}`;
const wantsLines = (w: Wants) => [["Around the place", WANTS_TEXT.around[w.around]], ["Other houses", WANTS_TEXT.neighbors[w.neighbors]], ["Stairs", WANTS_TEXT.stairs[w.stairs]], ["Shower", THEIR_SHOWER[w.shower]], ["What they can spend", `${saidText(w.spend, money)}${maxOf(w.spend) ? " a night" : ""}`]];

export function People() {
  const { trip, me, planner, act, say, today } = useTrip();
  useSawNews(newAbout(trip, "person", "phone", "pet"));
  const [reminding, setReminding] = useState<Person | null>(null);
  const [name, setName] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const shown = trip.people.find((p) => p.id === open);
  const markSent = (p: Person, sent: boolean) => act("PUT", `/people/${p.id}/link-sent`, { sent });
  const invite = async (p: Person) => { if (await send(`Hi ${p.name}! Here's our ${trip.title} trip. This link is just for you, and works on your phone and computer: ${linkFor(p.token!)}`, say) && !p.joined) await markSent(p, true); };
  return (
    <>
      <Head title="Who's coming" back={`#/t/${trip.id}/more`} />
      <div className="stack narrow">
        <ul className="rows">{trip.people.map((p) => {
          const tag = p.planner ? "Planner" : p.app === "no" ? "Doesn't use the app" : p.app === "child" ? "Child" : "";
          // A copy kept from before there were numbers doesn't say that anyone hasn't added one, and nothing says it about a child.
          const number = p.phone || (p.phone === "" && p.app !== "child" ? (p.id === me.id ? "You haven't added a number" : "Hasn't added a number") : ""), opens = planner || p.id === me.id;
          const what = <><Face person={p} size={44} /><span className="grow"><span className="named"><b>{p.name}{p.id === me.id ? " (you)" : ""}</b>{tag && <span className="tag">{tag}</span>}</span>{daysText(trip, p) && <span className="soft">{daysText(trip, p)}</span>}{number && <span className="soft">{number}</span>}</span></>;
          const left = planner && p.id !== me.id ? toAnswer(waitingOn(trip, p, today)) : 0;
          const jobs = planner && p.id !== me.id && usesApp(p) ? workCount(workLeft(trip, p.id, today)) : 0, jobsText = `${jobs} ${jobs === 1 ? "job" : "jobs"} left`;
          return (
            <li key={p.id} className="someone">
              {p.phone && p.id !== me.id ? <div className="line per">{opens ? <button type="button" className="open" onClick={() => setOpen(p.id)}>{what}</button> : <div className="open">{what}</div>}<span className="acts"><CallOrText person={p} />{opens && <Icon name="next" />}</span></div>
                : opens ? <button type="button" className="line" onClick={() => setOpen(p.id)}>{what}<Icon name="next" /></button> : <div className="line">{what}</div>}
              {planner && p.id !== me.id && p.leaving != null ? <div className="strip"><span>Isn't coming</span><a className="btn small" href={`#/t/${trip.id}/off/${p.id}`}>Take {p.name} off</a></div>
                : planner && usesApp(p) && !p.joined ? <div className="strip">{p.linkSent
                ? <><span className="grow">Link sent {sentOn(p.linkSent)}<span className="soft">Hasn't opened the trip</span></span><Btn kind="ghost small" onClick={() => invite(p)}>Send again</Btn></>
                : <><span>Hasn't opened the trip</span><Btn kind="small" onClick={() => invite(p)}>Send {p.name} the link</Btn></>}</div>
                : (left > 0 || jobs > 0) && <div className="strip"><span className="grow">{left > 0 ? `${left} to answer` : jobsText}{left > 0 && jobs > 0 && <span className="soft">{jobsText}</span>}</span>{usesApp(p) ? <Btn kind="small" onClick={() => setReminding(p)}>Remind {p.name}</Btn> : <a className="btn small" href={`#/t/${trip.id}/answer/${p.id}`}>Answer for {p.name}</a>}</div>}
            </li>
          );
        })}</ul>
        <Off />
        {planner && <form className="addrow" onSubmit={async (e) => { e.preventDefault(); if (await act("POST", "/people", { name })) setName(""); }}><Field label="Add someone" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sam" /><Btn type="submit" kind="dark">Add</Btn></form>}
        <Pets />
        {planner && <section className="stack tight"><h2>One link for a group text</h2><p>Whoever opens it picks their name. Their own link is easier for anyone who isn't used to apps.</p><Btn onClick={() => send(`Here's our ${trip.title} trip. Open this and pick your name: ${location.origin}/#/g/${trip.token}`, say)}>Send the group link</Btn></section>}
      </div>
      {reminding && <RemindSheet person={reminding} link={linkFor(reminding.token!)} onClose={() => setReminding(null)} />}
      {shown && <PersonSheet person={shown} invite={() => invite(shown)} markSent={(sent) => markSent(shown, sent)} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Who isn't coming anymore, with what's still to be paid. */
function Off() {
  const { trip, me, planner, act } = useTrip();
  const off = trip.off ?? [];
  if (!off.length) return null;
  const { owes, who } = settled(trip);
  return (
    <section><h2>Not coming</h2><ul className="rows">{off.map((p) => (
      <li key={p.id} className="someone">
        <div className="line"><Face person={p} size={44} /><span className="grow"><b>{p.name}</b>
          {owes.filter((o) => o.from === p.id).map((o) => <span key={o.to + o.currency} className="soft">Owes {who(o.to)} {money(o.cents, o.currency)}</span>)}
          {owes.filter((o) => o.to === p.id).map((o) => <span key={o.from + o.currency} className="soft">Gets {money(o.cents, o.currency)} from {who(o.from)}</span>)}</span></div>
        {planner && <div className="strip"><span>Can come after all?</span><Btn kind="small" onClick={() => act("POST", `/people/${p.id}/back`, {}, `${p.name} is back on the trip`)}>Put {p.name} back</Btn></div>}
      </li>
    ))}</ul></section>
  );
}

function PersonSheet({ person: p, invite, markSent, onClose }: { person: Person; invite: () => unknown; markSent: (sent: boolean) => unknown; onClose: () => void }) {
  const { trip, me, planner, act, say } = useTrip();
  const [name, setName] = useState(p.name), [phone, setPhone] = useState(p.phone ?? "");
  const mine = p.id === me.id, T = `#/t/${trip.id}`;
  const edited = { ...(name.trim() === p.name ? {} : { name }), ...(phone.trim() === (p.phone ?? "") ? {} : { phone }) }, unsaved = Object.keys(edited).length > 0;
  // One they gave themselves is only theirs to change.
  const theirs = !mine && !!p.phone && p.phoneBy === null;
  // Whoever plans the trip uses the app.
  const uses = usesApp(p);
  return (
    <Sheet title={mine ? "You" : p.name} unsaved={unsaved} onClose={onClose}>
      <div className="paints" role="group" aria-label="Color">{PAINTS.map((_, i) => <button type="button" key={i} aria-label={PAINT_NAMES[i]} aria-pressed={p.color === i} onClick={() => act("PATCH", `/people/${p.id}`, { color: i })}><Face person={{ color: i, name }} size={44} /></button>)}</div>
      <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} />
      {theirs ? <div><PlaceNumber phone={p.phone!} /><p className="hint">{p.name} added it, so only {p.name} can change it.</p></div>
        : p.phone !== undefined && <NumberField optional value={phone} onChange={(e) => setPhone(e.target.value)} hint={`${EVERYONE_SEES}${mine || !uses ? "" : ` ${p.name} is told you ${p.phone ? "changed" : "added"} it.`}`} />}
      <Btn kind="main" disabled={!unsaved} onClick={() => act("PATCH", `/people/${p.id}`, edited, "Saved")}>Save</Btn>
      {planner && !mine && !p.planner && <Ballot label={`How ${p.name} answers`} picked={USES_APP.indexOf(p.app ?? "yes")} onPick={(i) => act("PATCH", `/people/${p.id}`, { app: USES_APP[i] })}
        options={[{ text: `${p.name} uses the app`, more: "Gets their own link" }, { text: `${p.name} doesn't use the app`, more: `You answer for ${p.name}` }, { text: `${p.name} is a child`, more: "Isn't asked anything, and isn't in new costs" }]} />}
      {planner && !mine && !p.planner && p.app === "yes" && <Btn kind="dark" onClick={() => { startLooking(trip.id, p.id); go(`/t/${trip.id}`); }}>See what {p.name} sees</Btn>}
      {planner && !mine && p.app !== "child" && <a className={`btn ${uses ? "" : "dark"}`} href={`${T}/answer/${p.id}`}>Answer for {p.name}</a>}
      {planner && !mine && p.app === "no" && <a className="btn" href={`${T}/print/${p.id}`}>Print {p.name}'s plan</a>}
      {trip.startsOn && trip.endsOn && <TheirDays person={p} from={trip.startsOn} to={trip.endsOn} />}
      {planner && !mine && p.app !== "child" && (p.wants ? <section><h3>What they want in a place to stay</h3><dl>{wantsLines(p.wants).map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}{(trip.stops ?? []).map((s) => ({ s, said: differsText(onlyDifferent(p.wants!, p.wants!.at?.[s.id]), true) })).filter((x) => x.said.length).map(({ s, said }) => <div key={s.id}><dt>In {s.name}</dt><dd>{said.map((t) => <p key={t}>{t}</p>)}</dd></div>)}</dl>{p.wants.more && <p className="quote">{p.wants.more}</p>}{p.wantsBy && <p className="soft">{p.wantsBy === me.id ? "You" : nameOf(trip, p.wantsBy)} answered this for {p.name}.</p>}{p.wants.spendBy && <p className="soft">{p.wants.spendBy === me.id ? "You" : nameOf(trip, p.wants.spendBy)} answered what {p.name} can spend.</p>}</section> : uses && <p className="soft">They haven't said what they want in a place to stay.</p>)}
      {planner && !mine && uses && p.joined && <p className="soft">{p.email ? `Signs in with ${p.email}` : "Hasn't added an email. Their link is how they get in."}</p>}
      {planner && mine && !p.email && <section className="stack tight"><h3>Your link</h3><p>Open it on your other phone or computer. Anyone with it can change the trip, so don't share it.</p><Btn onClick={() => send(linkFor(p.token!), say)}>Copy my link</Btn></section>}
      {planner && !mine && uses && <Btn onClick={invite}>Send {p.name} their link</Btn>}
      {planner && !mine && uses && !p.joined && (p.linkSent
        ? <div className="stack tight"><p className="soft">Link sent {sentOn(p.linkSent)}</p><Btn kind="ghost" onClick={() => markSent(false)}>Mark as not sent</Btn></div>
        : <Btn kind="ghost" onClick={() => markSent(true)}>Mark as sent</Btn>)}
      {planner && !mine && uses && <Choice label="Can they change the plan?" value={p.planner ? "yes" : "no"} options={[["no", "No"], ["yes", "Yes, like you"]]} onChange={(v) => act("PATCH", `/people/${p.id}`, { planner: v === "yes" })} />}
      {planner && uses && <div className="stack tight"><Remove label={mine ? "Replace your link" : `Replace ${p.name}'s link`} sure={mine ? "Your old link will stop working, and your other phones and computers will be signed out." : `${p.name}'s old link will stop working, and they'll be signed out until you send the new one.${p.email ? " Their email comes off too, and goes back on if they're signed in when they open it." : ""}`} onRemove={() => act("POST", `/people/${p.id}/link`, {}, "The old link doesn't work anymore")} /><p className="soft">Do this if somebody else got it. The old link stops working, and {mine ? "you need" : `${p.name} needs`} the new one to get back in.</p></div>}
      {planner && !mine && (p.kept !== false ? <a className="btn ghost" href={`${T}/off/${p.id}`}>Take {p.name} off the trip</a> : <Remove label={`Take ${p.name} off the trip`} sure={`${p.name} hasn't opened the trip and isn't down for anything, so nothing is lost.`} onRemove={async () => { if (await act("DELETE", `/people/${p.id}`, undefined, "Taken off")) onClose(); }} />)}
    </Sheet>
  );
}
