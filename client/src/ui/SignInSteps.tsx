import { useState } from "react";
import { View } from "react-native";
import { api, messageOf } from "../lib/api.ts";
import { Btn, Field, Heading, T, Wrong } from "./kit.tsx";
import { space } from "./theme.ts";

/** An email address, then the code sent to it. The words are web/src/SignIn.tsx's. */
export function SignInSteps({ done }: { done: (id: string | null) => unknown }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [error, setError] = useState("");
  const send = async () => {
    setError("");
    try { await api("POST", "/sign-in", { email }); setCode(""); setStep("code"); } catch (e) { setError(messageOf(e)); }
  };
  const check = async (typed: string) => {
    setError("");
    try { const { id } = await api<{ id: string | null }>("POST", "/sign-in/code", { email, code: typed }); await done(id); } catch (e) { setError(messageOf(e)); }
  };
  if (step === "email") return (
    <View style={{ gap: space.s3 }}>
      <Field label="Your email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" placeholder="e.g. robin@example.com" hint="We'll email you a code. There's no password." />
      <Wrong>{error}</Wrong>
      <Btn kind="main" disabled={!email.trim()} onPress={send}>Email me a code</Btn>
    </View>
  );
  return (
    <View style={{ gap: space.s3 }}>
      <Heading>Check your email</Heading>
      <T>If <T bold>{email.trim()}</T> is on a trip here, you'll get an email with a code.</T>
      <Field label="6-digit code" value={code} autoFocus keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={7}
        onChangeText={(v) => { const typed = v.replace(/\D/g, "").slice(0, 6); setCode(typed); if (typed.length === 6 && typed !== code) void check(typed); }}
        hint="The code works for 15 minutes. No email? Check your spam folder." />
      <Wrong>{error}</Wrong>
      <Btn kind="main" disabled={code.length < 6} onPress={() => check(code)}>Continue</Btn>
      <Btn kind="ghost" onPress={send}>Send a new code</Btn>
      <Btn kind="ghost" onPress={() => { setError(""); setStep("email"); }}>Use another email</Btn>
    </View>
  );
}
