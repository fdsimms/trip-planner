import { Whos } from "../Who.tsx";
import { useState } from "react";
import type { Question } from "../../../shared/types.ts";
import { dayText } from "../../../shared/dates.ts";
import { asked, isAsked } from "../../../shared/asked.ts";
import { useTrip } from "../ctx.ts";
import { Btn, Field, Head, Icon, Nothing, Remove, Sheet } from "../ui.tsx";
import { AnsweredFor, Ballot, SaidForYou } from "../Answers.tsx";
import { useOpened } from "../unsaved.ts";

export function Questions() {
  const { trip, planner } = useTrip();
  const [asking, setAsking] = useState(false);
  const order = [...trip.questions].sort((a, b) => Number(a.settled != null) - Number(b.settled != null) || Number(a.mine != null) - Number(b.mine != null));
  return (
    <>
      <Head title="Questions" back={`#/t/${trip.id}/more`}>{planner && <Btn kind="small dark" onClick={() => setAsking(true)}><Icon name="plus" size={20} />Ask</Btn>}</Head>
      {order.some((q) => q.settled == null) && trip.people.length > 1 && <p className="soft">Everyone who has answered can see who picked what.</p>}
      {!order.length && <Nothing title="No questions yet"><p>{planner ? "Ask everyone something with a few choices, like where to spend the last night." : "You'll see them here when there's something to decide."}</p></Nothing>}
      <ul className="cards">{order.map((q) => <Ask key={q.id} q={q} />)}</ul>
      {asking && <AskSheet onClose={() => setAsking(false)} />}
    </>
  );
}

function Ask({ q }: { q: Question }) {
  const { trip, me, planner, act } = useTrip();
  const [closing, setClosing] = useState(false);
  const total = asked(trip.people).length;
  return (
    <li className="card stack">
      <div><h2>{q.title}</h2>{q.settled != null ? <p><b>Decided: {q.options[q.settled]}</b></p> : <p className="soft">{q.answered} of {total} answered{q.answerBy && <><br />Please answer by {dayText(q.answerBy)}</>}</p>}</div>
      <Ballot label={q.title} picked={q.mine} off={q.settled != null || !isAsked(me)} onPick={(option) => act("PUT", `/questions/${q.id}/vote`, { option })} options={q.options.map((text, i) => {
        const who = q.votes?.filter((v) => v.option === i).map((v) => v.personId) ?? [];
        return { text, more: who.length ? <Whos ids={who} /> : undefined, fill: q.votes ? who.length / total : undefined };
      })} />
      {q.forYou && q.settled == null && <SaidForYou by={q.forYou.by} answer={q.options[q.forYou.option]} />}
      {/* What you did for them shows even before the votes do. */}
      <AnsweredFor given={q.votes ?? q.said?.filter((s) => s.by === me.id) ?? []} />
      {planner && (q.settled != null ? <Btn kind="ghost" onClick={() => act("PUT", `/questions/${q.id}/settled`, { option: null })}>Open it again</Btn> : <Btn kind="ghost" onClick={() => setClosing(true)}>Decide, or delete it</Btn>)}
      {closing && <Sheet title="What did you decide?" unsaved={false} onClose={() => setClosing(false)}>
        <div className="stack tight">{q.options.map((o, i) => <Btn key={i} onClick={async () => { if (await act("PUT", `/questions/${q.id}/settled`, { option: i }, "Decided")) setClosing(false); }}>{o}</Btn>)}</div>
        <Remove label="Delete the question" sure="Delete it and everyone's answers?" onRemove={() => act("DELETE", `/questions/${q.id}`, undefined, "Deleted")} />
      </Sheet>}
    </li>
  );
}

function AskSheet({ onClose }: { onClose: () => void }) {
  const { act } = useTrip();
  const [title, setTitle] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [by, setBy] = useState("");
  const [, edited] = useOpened({ title, options, by });
  return (
    <Sheet title="Ask everyone" unsaved={edited} onClose={onClose}>
      <Field label="The question" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Where should we spend the last night?" />
      {options.map((o, i) => <Field key={i} label={`Choice ${i + 1}`} optional={i > 1} value={o} onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} placeholder={["e.g. By the airport", "e.g. In the city"][i] ?? "e.g. I don't mind"} />)}
      {options.length < 6 && <Btn kind="ghost" onClick={() => setOptions([...options, ""])}>Add another choice</Btn>}
      <Field label="Answer by" optional type="date" value={by} onChange={(e) => setBy(e.target.value)} />
      <Btn kind="main" onClick={async () => { if (await act("POST", "/questions", { title, options, answerBy: by }, "Asked")) onClose(); }}>Ask</Btn>
    </Sheet>
  );
}
