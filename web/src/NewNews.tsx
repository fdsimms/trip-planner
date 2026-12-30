import { useEffect } from "react";
import { problemLine } from "../../shared/news.ts";
import type { TripView } from "../../shared/types.ts";
import { api } from "./api.ts";
import { Face } from "./art.tsx";
import { nameOf, useTrip } from "./ctx.ts";
import { Icon } from "./ui.tsx";

/** For a planner: what's been answered that they haven't seen. Opening the place, or the dates, clears it. */
export function NewNews() {
  const { trip } = useTrip();
  const news = trip.news ?? [];
  if (!news.length) return null;
  return (
    <section><h2>New since you last looked</h2><ul className="rows">{news.map((n) => {
      const person = trip.people.find((p) => p.id === n.personId), name = nameOf(trip, n.personId);
      const stay = n.kind === "stay" ? trip.stays.find((s) => s.id === n.stayId) : undefined;
      return (
        <li key={`${n.kind} ${n.personId} ${n.kind === "stay" ? `${n.stayId} ${n.part}` : ""}`}>
          <a className="line" href={`#/t/${trip.id}/${n.kind === "stay" ? `house/${n.stayId}` : "dates"}`}>
            {person && <Face person={person} />}
            <span className="grow"><b>{n.kind === "stay" ? problemLine(name, n.part, n.answer) : `${name} answered about the dates`}</b>
              <span className="soft">{n.kind === "stay" ? stay?.title : `${n.works} of ${n.total} work`}</span>
              {n.by && <span className="soft">{nameOf(trip, n.by)} answered for {name}</span>}
              {n.kind === "stay" && n.note && <span className="soft">“{n.note}”</span>}</span>
            <Icon name="next" />
          </a>
        </li>
      );
    })}</ul></section>
  );
}

/** Says a planner has been shown what's new about a place or the dates. With no signal it stays new until the next look. */
export function useSawNews(thing: string) {
  const { trip, take } = useTrip();
  // Newest first, so the first one is as far as they've been shown.
  const upTo = trip.news?.find((n) => (n.kind === "stay" ? n.stayId : "dates") === thing)?.at;
  useEffect(() => {
    if (upTo) api<TripView>("PUT", `/trips/${trip.id}/news/seen`, { thing, upTo }).then(take, () => {});
  }, [thing, upTo, trip.id, take]);
}
