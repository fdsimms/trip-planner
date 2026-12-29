import { useState } from "react";
import { router } from "expo-router";
import { api, messageOf } from "../lib/api.ts";
import { DayField } from "../ui/DayField.tsx";
import { Btn, Choice, Field, Page, T, Title, Wrong } from "../ui/kit.tsx";

export function Start() {
  const [f, setF] = useState({ title: "", startsOn: "", endsOn: "", name: "", others: "" });
  const [known, setKnown] = useState<"yes" | "no">();
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (v: string) => setF((was) => ({ ...was, [k]: v }));
  const start = async () => {
    setError("");
    if (!known) return setError("Say whether you know the dates.");
    if (known === "yes" && (!f.startsOn || !f.endsOn)) return setError("Pick the first and last day.");
    const others = f.others.split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
    try {
      const { id } = await api<{ id: string }>("POST", "/trips", { ...f, ...(known === "yes" ? {} : { startsOn: "", endsOn: "" }), others });
      router.replace(`/t/${id}`);
    } catch (e) { setError(messageOf(e)); }
  };
  return (
    <Page>
      <Title>Start a trip</Title>
      <Field label="Where are you going?" value={f.title} onChangeText={set("title")} placeholder="e.g. Nova Scotia" />
      <Choice label="Do you know the dates?" value={known} options={[["yes", "Yes"], ["no", "Not yet"]]} onChange={setKnown} />
      {known === "no" && <T soft small>You can ask everyone which dates work for them next.</T>}
      {known === "yes" && <><DayField label="First day" value={f.startsOn} onChange={set("startsOn")} /><DayField label="Last day" value={f.endsOn} min={f.startsOn} onChange={set("endsOn")} /></>}
      <Field label="Your name" value={f.name} onChangeText={set("name")} autoComplete="given-name" placeholder="e.g. Robin" />
      <Field label="Who else is coming?" optional multiline value={f.others} onChangeText={set("others")} placeholder={"e.g. Pat\nLee"} hint="One name on each line. You can add more later." />
      <Wrong>{error}</Wrong>
      <Btn kind="main" onPress={start}>Start the trip</Btn>
      <Btn kind="ghost" onPress={() => router.back()}>Cancel</Btn>
    </Page>
  );
}
