import { useState } from "react";
import type { Person, StayFacts } from "../../shared/types.ts";

// The drawings. People are houses, painted like the rows along a harbor: a color each, the same everywhere.

export const PAINTS = ["#c23b2a", "#f5bd1f", "#2f7f9b", "#ffffff", "#5d8f7b", "#e58a3c", "#8a6bb0", "#d9738c"];
export const PAINT_NAMES = ["Red", "Yellow", "Blue", "White", "Green", "Orange", "Purple", "Pink"];
const DOORS = ["#f5bd1f", "#c23b2a", "#f5bd1f", "#0d5566", "#f5bd1f", "#13262d", "#f5bd1f", "#13262d"];
const INK = "#13262d";

function House({ x, y, w, h, paint, lit = false }: { x: number; y: number; w: number; h: number; paint: number; lit?: boolean }) {
  const r = h * 0.32;
  const ww = w * 0.2;
  const pane = lit ? "#ffd75e" : paint === 3 ? "#a9c4cc" : "#dff0f3";
  return (
    <g>
      <path d={`M${x - 4} ${y} L${x + w * 0.38} ${y - r} L${x + w + 4} ${y} Z`} fill={INK} className="roof" />
      <rect x={x} y={y} width={w} height={h} fill={PAINTS[paint]} />
      {[[0.14, 0.14], [0.62, 0.14], [0.14, 0.56]].map(([a, b]) => <rect key={`${a}${b}`} x={x + w * a} y={y + h * b} width={ww} height={h * 0.26} fill={pane} stroke={paint === 3 ? "#48606a" : "#fff"} strokeWidth={Math.max(1.2, w / 28)} />)}
      <rect x={x + w * 0.62} y={y + h * 0.54} width={ww} height={h * 0.46} fill={DOORS[paint]} />
    </g>
  );
}

/** A person as their house, for beside their name. */
export const Face = ({ person, size = 36 }: { person: Pick<Person, "color" | "ready">; size?: number }) => (
  <svg className="face" aria-hidden="true" width={size} height={size} viewBox="0 0 40 40"><House x={6} y={15} w={28} h={24} paint={person.color} lit={person.ready} /></svg>
);

/** The harbor at the top of Home: everyone's house, lit once nothing is waiting for them. The sky follows the clock, and somebody lives in the water. */
export function Harbor({ people }: { people: Person[] }) {
  const hour = new Date().getHours();
  const time = hour < 5 || hour >= 21 ? "night" : hour < 8 || hour >= 18 ? "dusk" : "day";
  const [sky, far, near, sea, wave] = { day: ["#bfe0e6", "#8fbfc6", "#4d8a86", "#0d5566", "#5fa3b1"], dusk: ["#f6cfae", "#c79a9c", "#5f7f86", "#24536a", "#c79a9c"], night: ["#14303c", "#1d4350", "#1f4a4b", "#0b2c38", "#2f6676"] }[time];
  const [whale, setWhale] = useState(0);
  const n = Math.max(people.length, 1);
  const w = Math.min(64, 700 / n - 14);
  const from = 400 - (n * (w + 14) - 14) / 2;
  const waiting = people.filter((p) => !p.ready).length;
  return (
    <div className="harbor">
      <svg viewBox="0 0 800 260" preserveAspectRatio="xMidYMax slice" role="img" aria-label={`A row of ${people.length} houses by the water. ${waiting ? `${people.length - waiting} have their lights on.` : "All of them have their lights on."}`}>
        <rect x="-900" width="2600" height="260" fill={sky} />
        {time === "night" && [[90, 30], [210, 52], [330, 22], [470, 44], [600, 26], [720, 56], [270, 80], [540, 74]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.8" fill="#fff" />)}
        {time === "night" ? <circle cx="660" cy="52" r="17" fill="#f4eed2" /> : time === "dusk" ? <circle cx="650" cy="104" r="22" fill="#f08a4b" /> : null}
        <path d="M-900 118 C-640 60 -260 176 0 130 C120 78 230 116 350 94 C490 70 640 118 800 80 C1100 20 1400 130 1700 90 V212 H-900 Z" fill={far} />
        <path d="M-900 150 C-600 176 -300 130 0 168 C160 138 330 160 470 146 C620 130 700 156 800 142 C1100 122 1400 172 1700 140 V212 H-900 Z" fill={near} />
        {people.map((p, i) => { const h = 58 + ((i * 7) % 16); return <House key={p.id} x={from + i * (w + 14)} y={196 - h} w={w} h={h} paint={p.color} lit={p.ready} />; })}
        <rect x="-900" y="196" width="2600" height="16" fill="#2d5c57" />
        <rect x="-900" y="212" width="2600" height="48" fill={sea} />
        <path d="M-420 236h70M-180 246h60M1010 238h70M1240 230h60M40 230h60M190 246h80M420 232h54M540 248h70M690 230h60" stroke={wave} strokeWidth="3" strokeLinecap="round" />
        {whale > 0 && <g key={whale} className="whale"><path d="M392 262 C392 240 388 232 370 222 C384 218 396 222 400 232 C404 222 416 218 430 222 C412 232 408 240 408 262 Z" fill={time === "night" ? "#5d8794" : INK} /></g>}
      </svg>
      <button type="button" className="sea" aria-label="Look for a whale" onClick={() => setWhale((x) => x + 1)} />
    </div>
  );
}

const Tree = ({ x, y, h }: { x: number; y: number; h: number }) => <path d={`M${x} ${y - h} L${x + h * 0.3} ${y} L${x - h * 0.3} ${y} Z`} fill="#2f6b5c" />;
/** What a house's surroundings are like, drawn from what the planner said. Shown until there are real pictures, and it says so. */
export function AroundArt({ around }: { around: StayFacts["around"] }) {
  const label = { town: "a house in a row on a street", edge: "a house at the edge of a town", alone: "a house on its own among trees", unknown: "a house in fog" }[around];
  return (
    <svg viewBox="0 0 390 230" role="img" aria-label={`A drawing of ${label}`}>
      <rect width="390" height="230" fill="#bfe0e6" /><path d="M0 120 C80 78 150 104 220 84 C290 66 340 90 390 78 V230 H0 Z" fill="#7fb0ac" />
      {around === "town" ? <><rect y="180" width="390" height="12" fill="#c9d2d4" /><rect y="192" width="390" height="38" fill="#4c5a60" /><path d="M0 211H390" stroke="#f5bd1f" strokeWidth="3" strokeDasharray="26 18" /></> : <path d="M0 176 C100 162 290 162 390 176 V230 H0 Z" fill="#6fa571" />}
      {around === "town" && <><House x={-26} y={112} w={70} h={68} paint={0} /><House x={60} y={104} w={66} h={76} paint={2} /><House x={250} y={110} w={64} h={70} paint={1} /><House x={332} y={102} w={74} h={78} paint={4} /></>}
      {around === "edge" && <><House x={8} y={132} w={46} h={42} paint={2} /><House x={68} y={128} w={46} h={46} paint={0} /><Tree x={300} y={180} h={70} /><Tree x={336} y={184} h={92} /><Tree x={368} y={180} h={62} /></>}
      {around === "alone" && <><Tree x={24} y={182} h={90} /><Tree x={58} y={180} h={66} /><Tree x={92} y={178} h={78} /><Tree x={296} y={178} h={74} /><Tree x={332} y={182} h={98} /><Tree x={368} y={180} h={70} /></>}
      <House x={148} y={104} w={82} h={around === "town" ? 76 : 70} paint={3} />
      {around === "unknown" && <rect width="390" height="230" fill="#dfe9ec" opacity=".82" />}
    </svg>
  );
}
export const RoomArt = () => (
  <svg viewBox="0 0 390 230" role="img" aria-label="A drawing of a bedroom">
    <rect width="390" height="230" fill="#d7e8ea" /><rect y="176" width="390" height="54" fill="#b98a5e" /><rect x="42" y="34" width="84" height="84" fill="#8fc7d6" stroke="#fff" strokeWidth="7" /><path d="M84 34V118M42 76H126" stroke="#fff" strokeWidth="5" />
    <path d="M160 84H338V150H160Z" fill="#7b5233" /><rect x="172" y="112" width="70" height="32" rx="8" fill="#fff" /><rect x="256" y="112" width="70" height="32" rx="8" fill="#fff" /><rect x="154" y="136" width="190" height="62" rx="8" fill="#c23b2a" /><rect x="154" y="136" width="190" height="16" fill="#e9eef0" /><path d="M164 198v14M334 198v14" stroke="#7b5233" strokeWidth="8" />
  </svg>
);
/** As many steps as there really are. */
export function StairsArt({ steps }: { steps: number | null }) {
  const n = Math.min(steps ?? 0, 24);
  const [w, h] = [Math.min(24, 300 / Math.max(n, 1)), Math.min(16, 170 / Math.max(n, 1))];
  return (
    <svg viewBox="0 0 390 230" role="img" aria-label={steps == null ? "A drawing of a front door" : `A drawing of ${steps} steps`}>
      <rect width="390" height="230" fill="#d7e8ea" /><rect y="206" width="390" height="24" fill="#b98a5e" />
      {n > 0 ? Array.from({ length: n }, (_, i) => <rect key={i} x={40 + i * w} y={206 - (i + 1) * h} width={390 - 40 - i * w} height={(i + 1) * h} fill={i % 2 ? "#b98a5e" : "#c99a6d"} />) : <><rect x="150" y="58" width="90" height="148" fill="#0d5566" stroke="#fff" strokeWidth="8" /><circle cx="224" cy="134" r="5" fill="#f5bd1f" /></>}
    </svg>
  );
}
