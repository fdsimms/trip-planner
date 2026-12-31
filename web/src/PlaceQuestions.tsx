import { KIND_TEXT } from "../../shared/parts.ts";
import { KINDS, type StayFacts } from "../../shared/types.ts";
import { send, useTrip } from "./ctx.ts";
import { Btn, Choice } from "./ui.tsx";

const PICKS = KINDS.map((k) => [k, KIND_TEXT[k] || "Don't know"] as const);
export const KindOfPlace = ({ value, onChange }: { value: StayFacts["kind"]; onChange: (kind: StayFacts["kind"]) => void }) => <Choice label="What kind of place is it?" value={value} options={PICKS} onChange={onChange} />;

export const AROUND = [["town", "In a town"], ["edge", "Edge of a town"], ["alone", "On its own"], ["unknown", "Don't know"]] as const;

const ASK_HOST = "Hi! Could you tell me roughly where the place is before we book?";
export const AskHost = () => {
  const { say } = useTrip();
  return <div className="note"><p><b>Ask the host before you book</b></p><p>Airbnb gives the exact address only after you book.</p><p className="quote">{ASK_HOST}</p><Btn onClick={() => send(ASK_HOST, say)}>Copy this message</Btn></div>;
};
