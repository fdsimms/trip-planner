import { bookedOn } from "../../shared/parts.ts";
import { GRACE, policiesFor, policyName, policySite, policyText, refundShort, policyDays, type CancelPolicy } from "../../shared/refunds.ts";
import { Field } from "./ui.tsx";

export interface RefundDraft { cancelPolicy: CancelPolicy; cancelBy: string | null; partBy: string | null; percent: string }

/** Whether the money comes back: the policies of the site it's booked on, or dates typed in. */
const HOTEL_NAMES: Partial<Record<CancelPolicy, string>> = { custom: "If we cancel in time" };
export function RefundPicker({ value: v, hotel, brief, via, url, checkIn, onChange }: { value: RefundDraft; /** Nobody names a hotel's policy, so there's only the day. */ hotel: boolean; /** Without getting part of it back, which can be added on the place's page. */ brief?: boolean; via: string; url: string; checkIn: string | null; onChange: (v: Partial<RefundDraft>) => void }) {
  const on = bookedOn({ via, url });
  const offered = policiesFor(on);
  // The picked one stays on the list even if the link has changed since.
  if (policySite(v.cancelPolicy) && !offered.includes(v.cancelPolicy)) offered.unshift(v.cancelPolicy);
  const options: CancelPolicy[] = hotel ? [...offered, "custom", "none", ""] : [...offered, "none", "custom", ""];
  const picked = policySite(v.cancelPolicy);
  const days = picked && checkIn ? refundShort({ ...v, ...policyDays(v.cancelPolicy, checkIn), checkIn }) : "";
  // Dates from a policy aren't carried into the typed ones: they're filled in only once someone types them.
  const pick = (cancelPolicy: CancelPolicy) => onChange({ cancelPolicy, ...(cancelPolicy === "custom" && !picked ? {} : { cancelBy: null, partBy: null, percent: "" }) });
  return (
    <>
      <div className="field" role="group" aria-label="Can we get our money back?">
        <span className="label">Can we get our money back?</span>
        {offered.length ? <span className="soft">The listing says which policy it has.</span> : !hotel && <span className="soft">Add an Airbnb or Vrbo link to pick one of their policies.</span>}
        <div className="choice list">{options.map((p) => (
          <button type="button" key={p} aria-pressed={v.cancelPolicy === p} onClick={() => pick(p)}><b>{(hotel && HOTEL_NAMES[p]) || policyName(p)}</b>{!(hotel && !policySite(p)) && policyText(p) && <span>{policyText(p)}</span>}</button>
        ))}</div>
        {policySite(v.cancelPolicy) === "Airbnb" && <span className="soft">{GRACE}</span>}
      </div>
      {picked && <div className="note">{days ? <><p><b>What that means</b></p><p className="pre">{days}</p></> : <p>Add the first night to see the last days to cancel.</p>}</div>}
      {v.cancelPolicy === "custom" && <>
        <Field label="Last day to get all of it back" optional type="date" value={v.cancelBy ?? ""} onChange={(e) => onChange({ cancelBy: e.target.value || null })} />
        {!brief && <Field label="Last day to get part of it back" optional type="date" value={v.partBy ?? ""} onChange={(e) => onChange({ partBy: e.target.value || null })} />}
        {v.partBy && <Field label="How much of it, in percent" inputMode="numeric" value={v.percent} onChange={(e) => onChange({ percent: e.target.value.replace(/\D/g, "") })} placeholder="e.g. 50" />}
      </>}
    </>
  );
}
