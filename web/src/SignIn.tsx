import { useState } from "react";
import { api } from "./api.ts";
import { forgetLinks } from "./links.ts";
import { lastTrip } from "./phone.ts";
import { forgetPush } from "./push.ts";
import { Btn, Field } from "./ui.tsx";

/** An email address, then the code sent to it. `trip` is the trip it's being added from, by someone who's on it already. */
export function SignInSteps({ trip, start = "", done }: { trip?: string; start?: string; done: (id: string | null) => unknown }) {
  const [email, setEmail] = useState(start);
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [error, setError] = useState("");
  const tell = (e: unknown) => setError((e as Error).message);
  const send = async () => {
    setError("");
    try { await api("POST", "/sign-in", { email, trip }); setCode(""); setStep("code"); return true; } catch (e) { tell(e); return false; }
  };
  const check = async (typed: string) => {
    setError("");
    try { const { id } = await api<{ id: string | null }>("POST", "/sign-in/code", { email, code: typed }); await done(id); } catch (e) { tell(e); }
  };
  const wrong = error && <p className="note off" role="alert">{error}</p>;
  if (step === "email") return (
    <form className="stack tight" onSubmit={(e) => { e.preventDefault(); }}>
      <Field label="Your email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="e.g. robin@example.com" hint="We'll email you a code. There's no password." />
      {wrong}
      <Btn type="submit" kind="main" disabled={!email.trim()} onClick={send}>Email me a code</Btn>
    </form>
  );
  return (
    <form className="stack tight" onSubmit={(e) => { e.preventDefault(); }}>
      <div className="stack tight"><h2>Check your email</h2><p>{trip ? "We sent a code to" : "Your code goes to"} <b>{email.trim()}</b>.</p>{/* Said to everyone, whether or not the address is on a trip. */}{!trip && <p className="soft">Nothing there after a minute? Check your spam folder. If it isn't there either, that address isn't on a trip here, so open the link you were sent.</p>}</div>
      <div className="digits"><Field label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus value={code} onChange={(e) => {
        const typed = e.target.value.replace(/\D/g, "").slice(0, 6);
        setCode(typed);
        if (typed.length === 6 && typed !== code) void check(typed);
      }} hint={`The code works for 15 minutes.${trip ? " No email? Check your spam folder." : ""}`} /></div>
      {wrong}
      <Btn type="submit" kind="main" disabled={code.length < 6} onClick={() => check(code)}>Continue</Btn>
      <div className="row"><Btn kind="ghost" onClick={send}>Send a new code</Btn><Btn kind="ghost" onClick={() => { setError(""); setStep("email"); }}>Use another email</Btn></div>
    </form>
  );
}
/** What's kept for when there's no signal goes too (sw.js), so the next person at this computer can't open it. */
export const signOut = () => api("POST", "/sign-out", {}).then(async () => { await forgetPush().catch(() => {}); if ("caches" in window) await caches.delete("data-v1").catch(() => false); forgetLinks(); lastTrip(null); location.hash = "#/"; location.reload(); });
