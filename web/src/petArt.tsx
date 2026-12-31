import type { ReactNode } from "react";
import type { Pet, PetKind } from "../../shared/types.ts";
import { PAINTS } from "./art.tsx";

const INK = "#13262d";

/** Inside a circle of 40. */
const HEADS: Record<PetKind, (light: boolean) => ReactNode> = {
  dog: () => <>
    <path d="M12.5 13.5C9 12 6.5 15 7 20.5c.3 3.5 2.6 5 4.6 3.5zM27.5 13.5C31 12 33.5 15 33 20.5c-.3 3.5-2.6 5-4.6 3.5z" fill="#6b4226" />
    <path d="M20 10.5c-5.5 0-9 3.7-9 9.5 0 7 3.8 11.5 9 11.5s9-4.5 9-11.5c0-5.8-3.5-9.5-9-9.5z" fill="#e9c48d" />
    <ellipse cx="20" cy="26" rx="5.2" ry="4.3" fill="#fff6e4" />
    <circle cx="16" cy="19.5" r="1.5" fill={INK} /><circle cx="24" cy="19.5" r="1.5" fill={INK} />
    <path d="M17.8 23.3h4.4c.5 0 .7.6.4 1L20.5 26.3a.7.7 0 0 1-1 0l-2.1-2c-.3-.4-.1-1 .4-1z" fill={INK} />
    <path d="M20 26.5v1.2m0 0c-.6 1-2 1-2.6.2m2.6-.2c.6 1 2 1 2.6.2" fill="none" stroke={INK} strokeLinecap="round" />
  </>,
  cat: () => <>
    <path d="M10.5 20 11 8.5l7 4.2zM29.5 20 29 8.5l-7 4.2z" fill="#4a5860" /><path d="M12.3 14.5l.3-3.3 3 1.9zM27.7 14.5l-.3-3.3-3 1.9z" fill="#e6a3b4" />
    <path d="M20 11.5c-6 0-10 3.8-10 9.3 0 6.2 4.2 10 10 10s10-3.8 10-10c0-5.5-4-9.3-10-9.3z" fill="#4a5860" />
    <ellipse cx="20" cy="26" rx="4.8" ry="3.5" fill="#dbe3e6" />
    <ellipse cx="15.7" cy="20" rx="2.2" ry="2.3" fill="#ffd75e" /><ellipse cx="24.3" cy="20" rx="2.2" ry="2.3" fill="#ffd75e" /><ellipse cx="15.7" cy="20" rx=".8" ry="1.9" fill={INK} /><ellipse cx="24.3" cy="20" rx=".8" ry="1.9" fill={INK} />
    <path d="M18.7 23.8h2.6L20 25.2z" fill="#d9738c" />
    <path d="M20 25.2v.9m0 0c-.5.9-1.6.9-2.1.2m2.1-.2c.5.9 1.6.9 2.1.2M13.5 25.2l-5-.7M13.5 26.8l-4.7.9M26.5 25.2l5-.7M26.5 26.8l4.7.9" fill="none" stroke={INK} strokeWidth=".9" strokeLinecap="round" />
  </>,
  // A paw, since it could be anything.
  other: (light) => <g fill={light ? INK : "#fff"}><ellipse cx="12" cy="18.5" rx="2.6" ry="3.5" transform="rotate(-20 12 18.5)" /><ellipse cx="17" cy="13.5" rx="2.7" ry="3.7" transform="rotate(-6 17 13.5)" /><ellipse cx="23" cy="13.5" rx="2.7" ry="3.7" transform="rotate(6 23 13.5)" /><ellipse cx="28" cy="18.5" rx="2.6" ry="3.5" transform="rotate(20 28 18.5)" /><path d="M20 19c-3.6 0-7 4.2-7 7.3 0 2.3 1.7 3.7 3.7 3.7 1.3 0 2-.6 3.3-.6s2 .6 3.3.6c2 0 3.7-1.4 3.7-3.7 0-3.1-3.4-7.3-7-7.3z" /></g>,
};

/** A pet, for beside its name: its head where a person has a letter. */
export function PetFace({ pet, size = 36 }: { pet: Pick<Pet, "color" | "kind">; size?: number }) {
  return (
    <svg className="face" aria-hidden="true" width={size} height={size} viewBox="0 0 40 40">
      <circle cx="20" cy="20" r={pet.color === 3 ? 19.25 : 20} fill={PAINTS[pet.color]} stroke={pet.color === 3 ? "#7c9099" : "none"} strokeWidth="1.5" />
      {HEADS[pet.kind]([1, 3, 5, 7].includes(pet.color))}
    </svg>
  );
}

/** A pet's circle and its name, the way `Who` has a person's. */
export const PetName = ({ pet, children }: { pet: Pick<Pet, "color" | "kind" | "name">; children?: ReactNode }) => <span className="who1"><PetFace pet={pet} size={22} /><span>{children ?? pet.name}</span></span>;

const BODIES: Record<PetKind, ReactNode> = {
  dog: <>
    <path d="M47 62c12-2 16-12 11-20" fill="none" stroke="#6b4226" strokeWidth="6" strokeLinecap="round" /><path d="M16 30c-6 14-7 26-6 40h38c3-16-2-32-14-42z" fill="#e9c48d" /><path d="M20 40c-2 8-2 16-1 24h12c1-9 0-17-2-24z" fill="#fff6e4" />
    <rect x="11" y="62" width="12" height="9" rx="4" fill="#e9c48d" /><rect x="26" y="62" width="12" height="9" rx="4" fill="#e9c48d" /><path d="M14 33q11 6 22 0" fill="none" stroke="#c23b2a" strokeWidth="5" strokeLinecap="round" />
  </>,
  cat: <>
    <path d="M42 66c16 3 20-10 12-22" fill="none" stroke="#4a5860" strokeWidth="6" strokeLinecap="round" /><path d="M17 32c-7 12-8 26-7 38h33c4-14-1-29-11-39z" fill="#4a5860" /><path d="M20 40c-2 8-2 15-1 21h11c1-8 0-14-2-21z" fill="#dbe3e6" />
    <rect x="12" y="62" width="11" height="9" rx="4" fill="#4a5860" /><rect x="26" y="62" width="11" height="9" rx="4" fill="#4a5860" /><path d="M15 34q10 5 20 0" fill="none" stroke="#c23b2a" strokeWidth="4" strokeLinecap="round" />
  </>,
  // What any of them could travel in.
  other: <><path d="M17 32v-7h20v7" fill="none" stroke="#6b4226" strokeWidth="4" strokeLinejoin="round" /><rect x="0" y="31" width="54" height="40" rx="7" fill="#2f7f9b" /><rect x="8" y="39" width="38" height="25" rx="4" fill={INK} /><path d="M15.6 39v25M23.2 39v25M30.8 39v25M38.4 39v25" stroke="#cfe0e4" strokeWidth="2" /></>,
};
/** Pets waiting on the grass outside a place, on top of `AroundArt`. A fourth wouldn't fit. */
export const SittingPets = ({ pets }: { pets: Pick<Pet, "id" | "kind">[] }) => <>{pets.slice(0, 3).map((p, i) => (
  <g key={p.id} transform={`translate(${[214, 84, 290][i]} 128)`}>{BODIES[p.kind]}{p.kind !== "other" && <g transform="translate(-9 -19) scale(1.7)">{HEADS[p.kind](true)}</g>}</g>
))}</>;
