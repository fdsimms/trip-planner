import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TripView } from "../../shared/types.ts";
import { APP_NAME } from "../../shared/app.ts";
import { dayKey, tripNow, whenText } from "../../shared/dates.ts";
import { waitingFor } from "../../shared/rules.ts";
import { myQuestions } from "../../shared/asked.ts";
import { datesLeft } from "../../shared/when.ts";
import { api, ApiError, kept as keptAnswer } from "./api.ts";
import { canHold, withHeld } from "../../shared/held.ts";
import { madeId, useHeld } from "./held.ts";
import { useCarry } from "./carried.ts";
import { TripContext, go, type Ctx } from "./ctx.ts";
import { Mark, TopBar } from "./Logo.tsx";
import { AskFirst, Btn, Head, Icon, type IconName, Nothing } from "./ui.tsx";
import { anyUnsaved, letGo } from "./unsaved.ts";
import { arrived, goBack, leaveTo } from "./nav.ts";
import { stopLooking, useLooking, ONLY_LOOKING } from "./looking.ts";
import { LeftOut, LookingBar } from "./LookingBar.tsx";
import { Front, Personal, Group, SignInLink } from "./screens/Front.tsx";
import { Home } from "./screens/Home.tsx";
import { Days, Draft, ItemSheet } from "./screens/Days.tsx";
import { Dates } from "./screens/Dates.tsx";
import { Houses, HousePage } from "./screens/Houses.tsx";
import { Look } from "./screens/Look.tsx";
import { EditHouse } from "./screens/EditHouse.tsx";
import { Ideas } from "./screens/Ideas.tsx";
import { Taxis } from "./screens/Taxis.tsx";
import { Travel } from "./screens/Travel.tsx";
import { More, Notes } from "./screens/More.tsx";
import { Settings } from "./screens/Settings.tsx";
import { You } from "./screens/You.tsx";
import { Packing } from "./screens/Packing.tsx";
import { Costs } from "./screens/Costs.tsx";
import { People } from "./screens/People.tsx";
import { AnswerFor } from "./screens/Answer.tsx";
import { NotComing } from "./screens/NotComing.tsx";
import { TakeOff } from "./screens/TakeOff.tsx";
import { Changes } from "./screens/Changes.tsx";
import { WantsPage } from "./screens/WantsPage.tsx";
import { SpendPage } from "./screens/SpendPage.tsx";
import { Claude, Connect } from "./screens/Connect.tsx";
import { Email } from "./screens/Email.tsx";
import { Notifications } from "./screens/Notifications.tsx";
import { SendIn } from "./screens/SendIn.tsx";
import { Print } from "./screens/Print.tsx";
import { Questions } from "./screens/Questions.tsx";
import { type Toast, Toasts, takeNext } from "./Toasts.tsx";
import { TripSwitch } from "./TripSwitch.tsx";
import { lastTrip, onOpened } from "./phone.ts";
import { bringPush } from "./push.ts";

const read = () => location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);

/** Which page it's on, and how to leave it once they've said that what isn't saved can go. */
function usePath() {
  const [path, setPath] = useState(read);
  const [leave, setLeave] = useState<(() => void) | null>(null);
  useEffect(() => {
    let here = location.hash, state = history.state;
    const on = () => {
      // The back gesture has already left, so this page's address is put back while they're asked.
      if (anyUnsaved() && location.hash !== here) { history.pushState(state, "", here); setLeave(() => () => { letGo(); history.back(); }); return; }
      arrived(here);
      here = location.hash;
      state = history.state;
      setPath(read());
      scrollTo(0, 0);
    };
    const press = (e: MouseEvent) => {
      const link = (e.target as Element).closest?.('a[href^="#"]');
      const to = link?.getAttribute("href"), back = link?.hasAttribute("data-back");
      if (!to || (to === location.hash && !back) || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (!back && !anyUnsaved()) return;
      e.preventDefault();
      e.stopPropagation();
      const leave = () => (back ? goBack(to) : go(to.slice(1)));
      if (anyUnsaved()) setLeave(() => leave);
      else leave();
    };
    addEventListener("hashchange", on);
    addEventListener("click", press, true);
    const deaf = onOpened((to) => (anyUnsaved() ? setLeave(() => () => go(to)) : go(to)));
    return () => { removeEventListener("hashchange", on); removeEventListener("click", press, true); deaf(); };
  }, []);
  return { path, ask: leave && <AskFirst title="Leave without saving?" leave="Leave without saving" onStay={() => setLeave(null)} onLeave={() => { setLeave(null); leave(); }} /> };
}

export function App() {
  const { path, ask } = usePath();
  return <><Page path={path} />{ask}</>;
}
function Page({ path }: { path: string[] }) {
  const at = useLooking();
  const [a, b, ...rest] = path;
  // Leaving the trip is the end of looking at it as somebody else.
  useEffect(() => { if (at && (a !== "t" || b !== at.trip)) stopLooking(); }, [at, a, b]);
  if (location.hash.startsWith("#/connect?")) return <Connect search={location.hash.slice("#/connect?".length)} />;
  if (a === "in" && b) return <SignInLink token={b} />;
  if (a === "p" && b) return <Personal token={b} />;
  if (a === "g" && b) return <Group token={b} />;
  if (a === "t" && b) return <Trip key={`${b} ${at?.trip === b ? at.person : ""}`} id={b} path={rest} />;
  return <Front />;
}

// Five tabs, with Ideas inside Days: the owner's choice, 29 December 2026, over a sixth tab for Travel.
const TABS: [string, IconName, string][] = [["", "home", "Home"], ["days", "days", "Days"], ["houses", "houses", "Stays"], ["travel", "travel", "Travel"], ["more", "more", "More"]];
/** Pages that are one column of things to read. */
const COLUMN = ["more", "settings", "you", "notes", "packing", "costs", "people", "questions", "wants", "spend", "claude", "email", "notifications", "send", "dates", "draft", "edit", "print", "answer", "off", "changes"];
const UNDER: Record<string, string> = { draft: "days", ideas: "days", dates: "more", packing: "more", costs: "more", people: "more", answer: "more", off: "more", changes: "more", questions: "more", wants: "more", spend: "more", notes: "more", claude: "more", email: "more", notifications: "more", send: "more", settings: "more", you: "more", house: "houses", look: "houses", edit: "houses", taxis: "travel" };

function Trip({ id, path }: { id: string; path: string[] }) {
  const [saved, setTrip] = useState<TripView | null>(null);
  const [failed, setFailed] = useState<ApiError | null>(null);
  const [kept, setKept] = useState(false);
  // When what's on the screen came from the server. It's null for a copy that doesn't say.
  const [from, setFrom] = useState<Date | null>(null);
  const [now, setNow] = useState(() => new Date());
  const today = dayKey(now);
  const [toast, setToast] = useState<Toast | null>(null);
  // A change that lands while the trip is being read again wins over that older copy.
  const turn = useRef(0);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    setNow(new Date());
    try {
      const t = await api<TripView>("GET", `/trips/${id}`);
      if (!t.preview) lastTrip(id);
      if (mine === turn.current) { setTrip(t); setFailed(null); setKept(!!keptAnswer); setFrom(keptAnswer ? keptAnswer.at : new Date()); }
    } catch (e) {
      if ([401, 403, 404].includes((e as ApiError).status)) lastTrip(null);
      if (mine === turn.current) { setFailed(e as ApiError); setKept(true); }
    }
  }, [id]);
  useEffect(() => {
    void load();
    const back = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", back);
    addEventListener("online", back);
    const every = setInterval(back, 60_000);
    return () => { document.removeEventListener("visibilitychange", back); removeEventListener("online", back); clearInterval(every); };
  }, [load]);
  // Drives take the server a moment to look up, so it's read again until they're in, and not forever.
  const looked = useRef(0);
  useEffect(() => {
    if (!saved?.looking || kept) { looked.current = 0; return; }
    if (looked.current++ > 5) return;
    const t = setTimeout(load, 1500);
    return () => clearTimeout(t);
  }, [saved, kept, load]);
  useEffect(() => {
    if (!toast || toast.stays) return;
    const t = setTimeout(() => setToast(null), toast.bad ? 7000 : toast.text.length > 40 ? 5000 : 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const say = useCallback((text: string, bad = false, stays = false) => setToast((t) => ({ text, bad, stays, n: (t?.n ?? 0) + 1 })), []);
  const take = useCallback((t: TripView) => { turn.current++; setTrip(t); setKept(false); setFrom(new Date()); }, []);
  const { held, hold, flush } = useHeld(id, saved?.preview ? undefined : saved?.me, take, say);
  // Carrying somebody else's tickets would take your own off the phone.
  useCarry(saved?.preview ? null : saved, !kept);
  const trip = useMemo(() => saved && withHeld(saved, held), [saved, held]);
  useEffect(() => { if (saved && !kept) void flush(); }, [saved, kept, flush]);
  // Whoever turned them on here still gets them when the address they go to has changed.
  useEffect(() => { if (saved?.push?.on && !kept) void bringPush(saved).catch((e) => console.error(e)); }, [saved?.push?.on, kept]);
  useEffect(() => { if (trip) document.title = trip.title; }, [trip?.title]);
  useEffect(() => { const text = trip ? takeNext() : ""; if (text) say(text); }, [!trip, say]);
  // Read again soon after a change, so the copy kept for when there's no signal has it too.
  const soon = useRef(0);
  const act: Ctx["act"] = useCallback(async (method, p, body, done) => {
    if (saved?.preview) { say(ONLY_LOOKING); return false; }
    const can = canHold(method, p);
    const sent = can && method === "POST" ? { ...(body as object), id: madeId() } : body;
    const later = () => { hold({ method, path: p, body: sent as Record<string, unknown> }); if (done) say(`${done}. It'll be sent when you have a signal.`); return true; };
    // What's already waiting goes first.
    if (can && held.length) { later(); void flush(); return true; }
    try {
      take(await api<TripView>(method, `/trips/${id}${p}`, sent, can ? 10_000 : undefined));
      if (done) say(done);
      clearTimeout(soon.current);
      soon.current = window.setTimeout(load, 1500);
      return true;
    } catch (e) {
      if (can && (e as ApiError).status === 0) { setKept(true); return later(); }
      say((e as Error).message, true);
      // 403 can be that they've been taken off the trip since this page was read.
      if ([403, 404, 409].includes((e as ApiError).status)) void load();
      return false;
    }
  }, [id, take, say, load, hold, flush, held.length, saved?.preview]);

  if (failed?.status === 401) return <main className="page"><Nothing title="You're not signed in here"><p>{failed.message}</p><a className="btn" href="#/">Sign in with your email</a></Nothing></main>;
  if (!trip) return failed ? <main className="page"><Nothing title="Couldn't open the trip"><p>{failed.message}</p><Btn onClick={load}>Try again</Btn></Nothing></main> : <Loading />;
  const me = trip.people.find((p) => p.id === trip.me)!;
  const ctx: Ctx = { trip, me, planner: me.planner, today, there: tripNow(trip, me, now), act, take, say };
  const [page = "", arg] = path;
  // Until there are dates, choosing them is what the Days tab is for.
  const at = page === "item" ? "" : page === "dates" && !trip.startsOn ? "days" : page === "print" ? (arg === "lists" ? "more" : "days") : UNDER[page] ?? page;
  const choosing = datesLeft(trip, me).length > 0;
  const waiting: Record<string, boolean> = { days: choosing && !trip.startsOn, houses: waitingFor(trip.stays, me, true, { startsOn: trip.startsOn, today }).length > 0, more: (choosing && !!trip.startsOn) || myQuestions(trip).length > 0 };
  // These are about an account or a phone, which here would be the planner's own.
  const theirOwn: Record<string, string> = { claude: "Use it from Claude", email: "Your email", notifications: "Notifications", send: "Send things in" };
  const screen = trip.preview && theirOwn[page] ? <><Head title={theirOwn[page]} back={`#/t/${id}/more`} /><div className="stack narrow"><LeftOut what={`This page is ${me.name}'s own, so only ${me.name} can open it.`} only={false} /></div></> : {
    "": <Home />, days: <Days />, draft: <Draft />, dates: <Dates />, houses: <Houses />, house: <HousePage key={arg} id={arg} ask={path[2] === "show"} />, look: <Look key={`${arg} ${path[2]}`} id={arg} person={path[2]} />, edit: <EditHouse key={arg} id={arg} added={path[2] === "new"} />, ideas: <Ideas />, travel: <Travel />, taxis: <Taxis />,
    more: <More />, settings: me.planner ? <Settings /> : <More />, you: <You key={arg} first={arg} />, notes: <Notes />, packing: <Packing key={`${arg} ${path[2]}`} first={arg} whose={path[2]} />, costs: <Costs />, people: <People />, answer: <AnswerFor key={arg} id={arg} />, off: <TakeOff key={arg} id={arg} />, changes: <Changes />, wants: <WantsPage />, spend: <SpendPage />, questions: <Questions />, claude: <Claude />, email: <Email />, notifications: <Notifications />, send: <SendIn />, print: <Print key={arg === "lists" ? arg : "plan"} what={arg} />,
    item: <><Home />{trip.items.filter((i) => i.id === arg).map((i) => <ItemSheet key={i.id} item={i} onClose={() => leaveTo(`#/t/${id}/`)} />)}</>,
  }[page] ?? <Home />;
  return (
    <TripContext.Provider value={ctx}>
      <TopBar href={trip.notComing ? undefined : `#/t/${id}/`} />
      {trip.preview && <LookingBar />}
      {kept && <div className="offline" role="status">
        <p>No signal. {from ? `This is the trip as it was ${whenText(from, now)}.` : "This is the trip as you last saw it."}</p>
        {held.length > 0 && <p>{held.length} {held.length === 1 ? "change" : "changes"} will be sent when you have a signal.</p>}
      </div>}
      {trip.notComing ? <main className="page front"><NotComing /></main> : <><main className={`page ${page === "" ? "front" : COLUMN.includes(page) || (page === "days" && !trip.startsOn) ? "column" : ""}`}>{screen}</main>
      <nav className="tabs" aria-label="Trip">
        <a className="home-mark" href={`#/t/${id}/`} aria-label={`${APP_NAME}: Home`}><Mark size={36} /></a>
        <strong><TripSwitch /></strong>
        {TABS.map(([p, icon, label]) => <a key={p} href={`#/t/${id}/${p}`} aria-current={at === p ? "page" : undefined}><span className="tabicon"><Icon name={icon} />{waiting[p] && <i title="Something is waiting for you" />}</span>{label}</a>)}
      </nav></>}
      <Toasts toast={toast} onClose={() => setToast(null)} />
    </TripContext.Provider>
  );
}
export const Loading = () => <main className="page" aria-busy="true" aria-label="Loading"><div className="ghosts"><i /><i /><i /></div></main>;
