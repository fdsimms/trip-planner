// How to pay someone back: what they typed about themselves, and the app each one opens where there is one.

export const PAY_KINDS = ["venmo", "cashapp", "zelle", "interac", "other"] as const;
export type PayKind = (typeof PAY_KINDS)[number];
export type PayWays = Partial<Record<PayKind, string>>;

export const PAY_NAMES: Record<PayKind, string> = { venmo: "Venmo", cashapp: "Cash App", zelle: "Zelle", interac: "Interac e-Transfer", other: "Something else" };

/** The names that go into an address are kept without their @ or $, and can't be anything but a name. */
export const HANDLES: Partial<Record<PayKind, RegExp>> = { venmo: /^[\w-]{1,40}$/, cashapp: /^\w{1,30}$/ };

export const payWays = (pay: PayWays | null | undefined): { kind: PayKind; name: string; text: string; url: string | null }[] =>
  PAY_KINDS.flatMap((kind) => {
    const v = pay?.[kind];
    if (!v) return [];
    const text = kind === "venmo" ? `@${v}` : kind === "cashapp" ? `$${v}` : v;
    const url = !HANDLES[kind]?.test(v) ? null : kind === "venmo" ? `https://venmo.com/u/${v}` : `https://cash.app/$${v}`;
    return [{ kind, name: PAY_NAMES[kind], text, url }];
  });
