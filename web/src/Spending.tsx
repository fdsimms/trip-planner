import { usesApp } from "../../shared/asked.ts";
import { names } from "../../shared/names.ts";
import { choosingPlaces } from "../../shared/rules.ts";
import { isMixed, ratesFor, spending, tooMuchFor, tooMuchRows } from "../../shared/spending.ts";
import { shownIn } from "../../shared/total.ts";
import type { StayFacts } from "../../shared/types.ts";
import { isOver } from "../../shared/when.ts";
import { phoneCurrency } from "./currency.ts";
import { useTrip } from "./ctx.ts";
import { FactSet, Rows } from "./Facts.tsx";
import { useRates } from "./rates.ts";

// What people can spend on places to stay, for planners alone. Nobody else is told that a place is more than somebody can spend.

/** Before and while they look for places. Once every night is booked it has done its job. */
export function Spending() {
  const { trip, planner, today } = useTrip();
  const on = planner && !isOver(trip, today) && choosingPlaces(trip);
  const { rates } = useRates(on && isMixed(trip)), said = on ? spending(trip, shownIn(trip, phoneCurrency()), rates) : null;
  if (!said) return null;
  return (
    <div className="stack tight narrow">
      <FactSet title="What people can spend" rows={said.rows} />
      <p className="soft">For each person, a night{said.currency ? `, in ${said.currency}` : ""}. Only planners can see this.</p>
    </div>
  );
}

/** As soon as the price is typed, before anyone else has seen the place. It never stops them. */
export function TooMuch({ stay, can }: { stay: Pick<StayFacts, "who" | "checkIn" | "checkOut" | "totalCents" | "currency" | "town">; can: "add" | "save" }) {
  const { trip } = useTrip();
  const { rates } = useRates(ratesFor(stay, trip.people, trip.stops));
  const over = tooMuchFor(stay, trip.people, trip.stops, rates), others = over.map((o) => o.person).filter((p) => p.id !== trip.me), told = others.filter(usesApp).map((p) => p.name);
  if (!over.length) return null;
  return (
    <section className="note off" role="status">
      <h3>More than {names([...(others.length < over.length ? ["you"] : []), ...others.map((p) => p.name)])} can spend</h3>
      <Rows rows={tooMuchRows(over, stay.currency, trip.me)} />
      <p>You can still {can} it.{told.length > 0 && ` ${names(told)} will see that it's more than they said.`}</p>
    </section>
  );
}
