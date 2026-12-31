import type { Currency } from "../../shared/types.ts";
import { currenciesFor, priceStarts } from "../../shared/countries.ts";
import { useTrip } from "./ctx.ts";
import { Choice, Field } from "./ui.tsx";

/** What a place costs. `currency` is null until somebody picks one, and then it starts as the one used where the place is. */
export function PriceFields({ hotel, price, onPrice, currency, starts, onCurrency }: { hotel: boolean; price: string; onPrice: (price: string) => void; currency: Currency | null; starts: ReturnType<typeof priceStarts>; onCurrency: (c: Currency) => void }) {
  const { trip } = useTrip();
  const now = currency ?? starts.currency;
  return (
    <>
      <Field label={hotel ? "Price for all the rooms" : "Price for the whole place"} optional inputMode="decimal" value={price} onChange={(e) => onPrice(e.target.value)} placeholder={hotel ? "e.g. 540" : "e.g. 1200"} hint={`${hotel ? "With taxes." : "With cleaning and taxes."} It's split evenly between everyone staying here.`} />
      <div className="stack tight">
        <Choice label="Currency" value={now} options={currenciesFor(trip, starts.currency, now).map((c) => [c, c] as const)} onChange={onCurrency} />
        {starts.why && now === starts.currency && <p className="hint">{starts.why}</p>}
      </div>
    </>
  );
}
