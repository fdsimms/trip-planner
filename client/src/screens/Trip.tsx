import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import type { TripView } from "../../../shared/types.ts";
import { rangeText } from "../../../shared/dates.ts";
import { api, messageOf } from "../lib/api.ts";
import { Btn, Heading, Loading, Page, T, Title } from "../ui/kit.tsx";

/** A first look at a trip. Its tabs aren't moved over from web/ yet. */
export function Trip() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [trip, setTrip] = useState<TripView | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<TripView>("GET", `/trips/${id}`).then(setTrip, (e) => setError(messageOf(e))); }, [id]);
  const back = <Btn kind="ghost" onPress={() => router.replace("/")}>Your trips</Btn>;
  if (error) return <Page><Title>Couldn't open the trip</Title><T>{error}</T>{back}</Page>;
  if (!trip) return <Loading />;
  return (
    <Page>
      <Title>{trip.title}</Title>
      <T soft>{trip.startsOn && trip.endsOn ? rangeText(trip.startsOn, trip.endsOn) : "Dates not picked yet"}</T>
      <Heading>Who's coming</Heading>
      {trip.people.map((p) => <T key={p.id}>{p.name}</T>)}
      {back}
    </Page>
  );
}
