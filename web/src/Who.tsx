import type { ReactNode } from "react";
import { Face } from "./art.tsx";
import { nameOf, personOf, useTrip } from "./ctx.ts";

// A name goes with its person's circle before it wherever it labels something: a row, a list, a button that picks them. Inside a
// sentence, a heading or a button that does something, it's the word alone (the owner's choice, 31 December 2026, over circles there too).

/** `you` is what whoever is looking is called here, where it isn't their name. */
export function Who({ id, you }: { id: string | null; you?: "You" | "Me" | "you" }) {
  const { trip } = useTrip();
  const person = personOf(trip, id);
  return <span className="who1">{person && <Face person={person} size={22} />}<span>{you && id === trip.me ? you : nameOf(trip, id)}</span></span>;
}

/** Their circle before a label that isn't only their name, such as "Kit said". */
export function Labeled({ id, children }: { id: string; children: ReactNode }) {
  const { trip } = useTrip();
  const person = personOf(trip, id);
  return <span className="who1">{person && <Face person={person} size={22} />}<span>{children}</span></span>;
}

/** Several of them, each after their own circle (the owner's choice, the same day, over the circles overlapping and then the names). */
export function Whos({ ids, you, className = "" }: { ids: string[]; you?: "You" | "Me"; className?: string }) {
  return <span className={`whos ${className}`}>{ids.map((id) => <Who key={id} id={id} you={you} />)}</span>;
}
