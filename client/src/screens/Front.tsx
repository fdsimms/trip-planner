import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import type { Front as FrontView } from "../../../shared/types.ts";
import { APP_NAME } from "../../../shared/app.ts";
import { rangeText } from "../../../shared/dates.ts";
import { api, messageOf } from "../lib/api.ts";
import { Btn, Loading, Page, T, Title, Wrong } from "../ui/kit.tsx";
import { SignInSteps } from "../ui/SignInSteps.tsx";
import { space, useColors } from "../ui/theme.ts";

/** Signing in, then your trips. */
export function Front() {
  const c = useColors();
  const [got, setGot] = useState<FrontView | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => api<FrontView>("GET", "/trips").then((f) => { setGot(f); setError(""); }, (e) => setError(messageOf(e))), []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  if (!got) return error ? <Page><Title>Couldn't open your trips</Title><T>{error}</T><Btn onPress={load}>Try again</Btn></Page> : <Loading />;
  const { trips, email } = got;
  const needsEmail = got.asks && !email;
  return (
    <Page>
      <View><Title>{trips.length || email ? "Your trips" : APP_NAME}</Title>{!trips.length && !email && <T>Plan a trip together.</T>}</View>
      <Wrong>{error}</Wrong>
      {trips.length > 0 && <View>{trips.map((t) => (
        <Pressable key={t.id} accessibilityRole="link" onPress={() => router.push(`/t/${t.id}`)} style={{ paddingVertical: space.s3, borderBottomWidth: 1, borderColor: c.line }}>
          <T bold>{t.title}</T>
          <T soft small>{t.startsOn && t.endsOn ? rangeText(t.startsOn, t.endsOn) : "Dates not picked yet"}</T>
        </Pressable>
      ))}</View>}
      {!trips.length && email && <T>None yet.</T>}
      {needsEmail ? <SignInSteps done={load} /> : <Btn kind={trips.length ? "plain" : "main"} onPress={() => router.push("/start")}>Start a new trip</Btn>}
      {email && <View style={{ gap: space.s1 }}><T soft>Signed in as <T bold>{email}</T></T><Btn kind="ghost" onPress={() => api("POST", "/sign-out", {}).then(load, (e) => setError(messageOf(e)))}>Sign out</Btn></View>}
    </Page>
  );
}
