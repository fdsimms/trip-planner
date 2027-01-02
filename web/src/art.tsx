import { useState, type ReactNode } from "react";
import type { Person, Scene, StayFacts } from "../../shared/types.ts";
import { names } from "./ctx.ts";

// The drawings. A trip's scene is scenery only: one building doesn't stand for one person, and every window is lit.
// People are a circle with their initial, in a color of their own, the same everywhere (the owner's choice, 29 December 2026,
// over a house each whose lights said who was waiting: it read as everyone having their own house).

export const PAINTS = ["#c23b2a", "#f5bd1f", "#2f7f9b", "#ffffff", "#4d7d69", "#e58a3c", "#8a6bb0", "#d9738c"];
export const PAINT_NAMES = ["Red", "Yellow", "Blue", "White", "Green", "Orange", "Purple", "Pink"];
const DOORS = ["#f5bd1f", "#c23b2a", "#f5bd1f", "#0d5566", "#f5bd1f", "#13262d", "#f5bd1f", "#13262d"];
const INK = "#13262d";
const GLASS = "#ffd75e";

/** A person, for beside their name. The name is said by the words next to it, so this is only a picture. */
export function Face({ person, size = 36 }: { person: Pick<Person, "color" | "name">; size?: number }) {
  const light = [1, 3, 5, 7].includes(person.color);
  return (
    <svg className="face" aria-hidden="true" width={size} height={size} viewBox="0 0 40 40">
      {/* Out to the edge of the box, where the ring around circles that lap over each other starts. White's outline is kept inside it. */}
      <circle cx="20" cy="20" r={person.color === 3 ? 19.25 : 20} fill={PAINTS[person.color]} stroke={person.color === 3 ? "#7c9099" : "none"} strokeWidth="1.5" />
      <text x="20" y="20" dy=".36em" textAnchor="middle" fontSize="18" fontWeight="700" fill={light ? INK : "#fff"}>{[...person.name.trim()][0]?.toUpperCase()}</text>
    </svg>
  );
}

// How many circles fit beside a name. With more people, the last one says how many are left.
const FACES = 4;
export function Going({ people }: { people: Pick<Person, "id" | "color" | "name">[] }) {
  const shown = people.length > FACES ? people.slice(0, FACES - 1) : people;
  return (
    <span className="going" role="img" aria-label={names(people.map((p) => p.name))}>
      {shown.map((p) => <Face key={p.id} person={p} size={28} />)}
      {people.length > shown.length && <i>+{people.length - shown.length}</i>}
    </span>
  );
}

export const SCENE_NAMES: Record<Scene, string> = { harbor: "Harbor", mountains: "Mountains", beach: "Beach", city: "City", lake: "Lake and woods", desert: "Desert", jungle: "Jungle" };

interface Shape { scene: Scene; x: number; base: number; w: number; h: number; paint: number }
/** One building of the scene's kind, standing on `base`. */
function Building({ scene, x, base, w, h, paint }: Shape) {
  const color = PAINTS[paint];
  const trim = paint === 3 ? "#c5d3d8" : "#fff";
  const y = base - h, mid = x + w / 2, line = Math.max(3, w * 0.09);
  const win = (wx: number, wy: number, ww = w * 0.22, wh = w * 0.26, key?: string | number) => <rect key={key} x={wx} y={wy} width={ww} height={wh} rx="1" fill={GLASS} stroke={trim} strokeWidth={w / 22} />;
  const door = (dx: number, floor: number, dh: number) => <rect x={dx} y={floor - dh} width={w * 0.24} height={dh} fill={DOORS[paint]} stroke={trim} strokeWidth={w / 26} />;
  const roof = (d: string) => <path d={d} fill="none" stroke={INK} className="roof" strokeWidth={line} strokeLinecap="round" strokeLinejoin="round" />;
  const boards = (from: number, to: number, opacity: number) => Array.from({ length: Math.max(0, Math.floor((to - from) / 9) - 1) }, (_, i) => <path key={i} d={`M${x} ${from + (i + 1) * 9}h${w}`} stroke="#000" strokeOpacity={opacity} />);
  if (scene === "mountains") return (
    <g>
      <path d={`M${x} ${base}L${mid} ${y}L${x + w} ${base}Z`} fill={color} />
      {roof(`M${x - 3} ${base}L${mid} ${y - 3}L${x + w + 3} ${base}`)}
      {win(mid - w * 0.14, base - h * 0.6, w * 0.28)}{door(mid - w * 0.12, base, h * 0.3)}
    </g>
  );
  if (scene === "beach") {
    const floor = base - w * 0.34;
    return (
      <g>
        {[0.08, 0.45, 0.84].map((k) => <rect key={k} x={x + w * k} y={floor} width={w * 0.08} height={w * 0.36} fill="#8a6347" />)}
        <rect x={x} y={floor - h} width={w} height={h} fill={color} />
        <path d={`M${x - w * 0.12} ${floor - h + 2}L${mid} ${floor - h - w * 0.4}L${x + w * 1.12} ${floor - h + 2}Z`} fill={INK} className="roof" />
        <rect x={x - w * 0.08} y={floor} width={w * 1.16} height={w * 0.1} fill="#8a6347" />
        {win(x + w * 0.16, floor - h * 0.75)}{door(x + w * 0.6, floor, h * 0.7)}
      </g>
    );
  }
  if (scene === "city") return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill={color} />
      <rect x={x - 3} y={y - w * 0.13} width={w + 6} height={w * 0.16} fill={INK} className="roof" />
      {Array.from({ length: Math.max(1, Math.floor((h - w * 0.7) / (w * 0.5))) }, (_, i) => <g key={i}>{win(x + w * 0.16, y + w * 0.22 + i * w * 0.5)}{win(x + w * 0.62, y + w * 0.22 + i * w * 0.5)}</g>)}
      {door(mid - w * 0.12, base, w * 0.48)}
    </g>
  );
  if (scene === "desert") return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={w * 0.14} fill={color} stroke={paint === 3 ? "#c5d3d8" : "none"} />
      <rect x={x} y={base - w * 0.2} width={w} height={w * 0.2} fill={color} />
      {[0.2, 0.5, 0.8].map((k) => <circle key={k} cx={x + w * k} cy={y + w * 0.18} r={w * 0.05} fill="#6b4a34" />)}
      {win(x + w * 0.16, y + w * 0.36)}{door(x + w * 0.6, base, w * 0.5)}
    </g>
  );
  if (scene === "lake") return (
    <g>
      <rect x={x + w * 0.7} y={y - w * 0.5} width={w * 0.16} height={w * 0.46} fill="#7b5233" />
      <rect x={x} y={y} width={w} height={h} fill={color} />
      {boards(y, base, 0.2)}
      <path d={`M${x - w * 0.14} ${y + 3}L${mid} ${y - w * 0.5}L${x + w * 1.14} ${y + 3}Z`} fill="#7b5233" />
      {win(x + w * 0.16, y + h * 0.2)}{door(x + w * 0.6, base, h * 0.56)}
    </g>
  );
  if (scene === "jungle") {
    const floor = base - w * 0.22;
    return (
      <g>
        {[0.12, 0.8].map((k) => <rect key={k} x={x + w * k} y={floor} width={w * 0.09} height={w * 0.24} fill="#6d5138" />)}
        <rect x={x} y={floor - h} width={w} height={h} fill={color} />
        <path d={`M${x - w * 0.1} ${floor - h + 2}L${mid} ${floor - h - w * 0.45}L${x + w * 1.1} ${floor - h + 2}Z`} fill={INK} className="roof" />
        {win(x + w * 0.16, floor - h * 0.78)}{door(x + w * 0.6, floor, h * 0.6)}
      </g>
    );
  }
  const r = w * 0.42;
  return (
    <g>
      <path d={`M${x} ${y}L${mid} ${y - r}L${x + w} ${y}Z`} fill={color} />
      <rect x={x} y={y} width={w} height={h} fill={color} />
      {boards(y, base, 0.08)}
      {roof(`M${x - 4} ${y + 2}L${mid} ${y - r - 2}L${x + w + 4} ${y + 2}`)}
      <circle cx={mid} cy={y - r * 0.34} r={w * 0.09} fill={GLASS} stroke={trim} strokeWidth={w / 26} />
      {win(x + w * 0.16, y + h * 0.1)}{win(x + w * 0.62, y + h * 0.1)}{win(x + w * 0.16, y + h * 0.55)}
      {door(x + w * 0.6, base, h * 0.45)}
    </g>
  );
}

const Pine = ({ x, y, h, fill = "#2f6b5c" }: { x: number; y: number; h: number; fill?: string }) => <path d={`M${x} ${y - h}L${x + h * 0.28} ${y - h * 0.42}H${x + h * 0.14}L${x + h * 0.36} ${y}H${x - h * 0.36}L${x - h * 0.14} ${y - h * 0.42}H${x - h * 0.28}Z`} fill={fill} />;
const Palm = ({ x, y, h }: { x: number; y: number; h: number }) => (
  <g fill="none" strokeLinecap="round">
    <path d={`M${x} ${y}Q${x + h * 0.09} ${y - h * 0.5} ${x + 3} ${y - h}`} stroke="#8a6347" strokeWidth={h / 18} />
    {[[-28, 8], [-20, -12], [2, -20], [22, -10], [28, 10]].map(([dx, dy]) => <path key={dx} d={`M${x + 3} ${y - h}q${(dx * 0.4 * h) / 110} ${((dy - 10) * h) / 110} ${(dx * h) / 110} ${(dy * h) / 110}`} stroke="#2f6b5c" strokeWidth={h / 16} />)}
  </g>
);
const Cactus = ({ x, y, h }: { x: number; y: number; h: number }) => <path d={`M${x} ${y}V${y - h}M${x} ${y - h * 0.45}h${-h * 0.19}v${-h * 0.3}M${x} ${y - h * 0.6}h${h * 0.19}v${-h * 0.25}`} stroke="#3f7a5c" strokeWidth={h / 8} fill="none" strokeLinecap="round" strokeLinejoin="round" />;
/** Whatever grows there. */
const Plant = ({ scene, x, y, h }: { scene: Scene; x: number; y: number; h: number }) =>
  scene === "beach" || scene === "jungle" ? <Palm x={x} y={y} h={h} /> : scene === "desert" ? <Cactus x={x} y={y} h={h * 0.7} />
    : scene === "city" ? <g><rect x={x - 2} y={y - h * 0.4} width="5" height={h * 0.4} fill="#8a6347" /><circle cx={x} cy={y - h * 0.5} r={h * 0.24} fill="#4d7d69" /></g> : <Pine x={x} y={y} h={h} />;

// The banner: 1000 by 250, with the land running on well past both sides so any width is filled.
const WIDE = { from: -900, width: 2800 };
const Band = ({ y, height, fill }: { y: number; height: number; fill: string }) => <rect x={WIDE.from} y={y} width={WIDE.width} height={height} fill={fill} />;
const hills = (far: string, near: string) => (
  <>
    <path d="M-900 118C-640 60-260 176 0 130C120 78 230 116 450 94C590 70 740 118 1000 80C1300 20 1600 130 1900 90V212H-900Z" fill={far} />
    <path d="M-900 150C-600 176-300 130 0 168C160 138 330 160 530 146C720 130 860 156 1000 142C1300 122 1600 172 1900 140V212H-900Z" fill={near} />
  </>
);
const ripples = (color: string) => <path d="M-420 234h70M-180 244h60M60 232h60M200 243h80M520 235h54M700 245h70M880 231h60M1140 240h70M1400 230h60" stroke={color} strokeWidth="3" strokeLinecap="round" />;

interface Land {
  sky: string;
  /** What's behind the buildings, and what's under them. */
  back: ReactNode; ground: ReactNode;
  base: number; width: number; heights: number[];
}
const LANDS: Record<Scene, Land> = {
  harbor: {
    sky: "#cfe8ee", base: 190, width: 60, heights: [70, 58, 80, 63, 73, 60],
    back: hills("#a5ced3", "#7fb3ad"),
    ground: <><Band y={190} height={60} fill="#14677a" /><rect x="134" y="190" width="732" height="9" rx="2" fill="#8a6347" />{ripples("#5fa3b1")}</>,
  },
  mountains: {
    sky: "#d5e9f2", base: 200, width: 62, heights: [96, 82, 112, 88, 104, 78],
    back: <><path d="M-900 200L-560 80L-300 150L-80 40L150 180L330 30L480 150L640 70L790 170L900 60L1150 190L1400 50L1900 200Z" fill="#8fb0bd" /><path d="M330 30l28 36-18-7-12 11-11-9-14 8zM900 60l24 30-15-6-10 9-9-7-12 7zM-80 40l27 34-17-6-11 10-11-9-13 7z" fill="#fff" />{[40, 90, 920, 970].map((x, i) => <Pine key={x} x={x} y={204} h={i % 2 ? 110 : 90} />)}</>,
    ground: <Band y={200} height={50} fill="#4f7f5f" />,
  },
  beach: {
    sky: "#cfeaf0", base: 204, width: 58, heights: [48, 40, 52, 43, 50, 40],
    back: <><Band y={140} height={62} fill="#3d97a8" /><path d="M40 160h30M300 170h36M560 154h24M820 166h30" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".6" /></>,
    ground: <><Band y={198} height={52} fill="#ecd3a2" /><Palm x={96} y={212} h={130} /><Palm x={912} y={214} h={104} /></>,
  },
  city: {
    sky: "#d9ecf2", base: 200, width: 52, heights: [128, 104, 150, 114, 138, 94],
    back: <>{[-420, -240, -80, 40, 150, 260, 390, 520, 650, 760, 870, 1010, 1160, 1330].map((x, i) => <rect key={x} x={x} y={[96, 60, 84, 44, 100, 66][i % 6]} width={[64, 48, 80, 52, 70][i % 5]} height="160" fill="#a9c6d1" />)}</>,
    ground: <><Band y={200} height={12} fill="#c9d2d4" /><Band y={212} height={38} fill="#4c5a60" /></>,
  },
  lake: {
    sky: "#d3ebe6", base: 194, width: 58, heights: [52, 46, 60, 48, 56, 44],
    back: <>{Array.from({ length: 34 }, (_, i) => <Pine key={i} x={-380 + i * 54} y={180} h={[80, 112, 72, 100, 120, 88, 108][i % 7]} fill="#5a8f7c" />)}<Band y={170} height={32} fill="#6fa571" /></>,
    ground: <><Band y={194} height={56} fill="#2f7f9b" /><rect x="140" y="194" width="720" height="8" rx="2" fill="#8a6347" />{ripples("#7fb4c6")}</>,
  },
  desert: {
    sky: "#f6dcc0", base: 200, width: 58, heights: [58, 48, 70, 54, 64, 46],
    back: <path d="M-900 206V140h120l30-60h90l26 60h520V130h50l20-52h80l24 52h70v70h500v-30h40l30-70h96l24 60h200V110h56l26-50h88l30 80h60v66Z" fill="#c4866a" />,
    ground: <><Band y={200} height={50} fill="#d9a873" /><Cactus x={104} y={208} h={72} /><Cactus x={902} y={210} h={54} /></>,
  },
  jungle: {
    sky: "#d8eee2", base: 198, width: 58, heights: [50, 44, 58, 46, 54, 44],
    back: <>
      <path d="M-900 150C-700 150-640 50-540 60S-430 150-340 140C-260 130-240 66-180 70S-90 150 0 150C60 150 70 40 130 46S190 150 250 140C300 130 300 66 350 70S410 150 480 132C540 118 560 30 620 44S670 140 730 120C800 100 850 130 1000 90C1150 50 1200 150 1300 130S1400 40 1500 70S1700 150 1900 110V212H-900Z" fill="#8fbfa6" />
      {Array.from({ length: 62 }, (_, i) => { const r = [44, 34, 52, 38][i % 4]!, x = -880 + i * 46; return <g key={i} fill={i % 2 ? "#3f7f58" : "#4f9468"}><circle cx={x} cy={178 - r} r={r * 0.7} /><circle cx={x - r * 0.5} cy={192 - r} r={r * 0.5} /><circle cx={x + r * 0.5} cy={190 - r} r={r * 0.55} /><rect x={x - 4} y={186 - r} width="8" height={r} /></g>; })}
      <Band y={184} height={16} fill="#3f7a55" />
    </>,
    ground: <><Band y={198} height={52} fill="#6f9c8a" />{ripples("#b7d6c8")}<Palm x={92} y={208} h={126} /><Palm x={914} y={212} h={108} /></>,
  },
};
const ORDER = [0, 1, 2, 3, 4, 5, 7, 6];
const COUNT = 11;
type Time = "day" | "dusk" | "night";

function Land({ scene, time }: { scene: Scene; time: Time }) {
  const land = LANDS[scene];
  const gap = 6, from = 500 - (COUNT * (land.width + gap) - gap) / 2;
  return (
    <>
      <rect x={WIDE.from} width={WIDE.width} height="250" fill={time === "night" ? "#14303c" : time === "dusk" ? "#f6cfae" : land.sky} />
      {time === "night" && [[90, 30], [210, 52], [330, 22], [470, 44], [600, 26], [720, 56], [270, 80], [540, 74]].map(([x, y]) => <circle key={x} cx={x + 100} cy={y} r="1.8" fill="#fff" />)}
      <circle cx="390" cy={time === "dusk" ? 90 : 48} r="19" fill={time === "night" ? "#f4eed2" : time === "dusk" || scene === "desert" ? "#f08a4b" : "#fbe29a"} />
      {land.back}
      {land.ground}
      {/* Night and dusk fall on the land, not on the buildings' lit windows. */}
      {time !== "day" && <rect x={WIDE.from} width={WIDE.width} height="250" fill={time === "night" ? "#0b1d2a" : "#5a3350"} opacity={time === "night" ? 0.45 : 0.14} />}
      {Array.from({ length: COUNT }, (_, i) => {
        const at = (i + 4) % 6;
        return <Building key={i} scene={scene} x={from + i * (land.width + gap)} base={land.base} w={land.width} h={land.heights[at]} paint={ORDER[(i + 6) % ORDER.length]} />;
      })}
    </>
  );
}

/** The scene across the top of a page. The sky follows the clock, and where there's sea, somebody lives in it. */
export function Banner({ scene = "harbor", children }: { scene?: Scene; /** What sits on top of the drawing. */ children?: ReactNode }) {
  const hour = new Date().getHours();
  const time: Time = hour < 5 || hour >= 21 ? "night" : hour < 8 || hour >= 18 ? "dusk" : "day";
  const [whale, setWhale] = useState(0);
  const sea = scene === "harbor" || scene === "beach";
  // A copy of the trip kept from before there were scenes has none.
  const kind = LANDS[scene] ? scene : "harbor";
  return (
    <div className="banner">
      <svg viewBox="0 0 1000 250" preserveAspectRatio="xMidYMax slice" role="img" aria-label={`Illustration: ${SCENE_NAMES[kind].toLowerCase()}`}>
        <Land scene={kind} time={time} />
        {whale > 0 && sea && <g key={whale} className="whale"><path d="M492 252C492 230 488 222 470 212C484 208 496 212 500 222C504 212 516 208 530 212C512 222 508 230 508 252Z" fill={time === "night" ? "#5d8794" : INK} /></g>}
      </svg>
      {sea && <button type="button" className="sea" aria-label="Look for a whale" onClick={() => setWhale((x) => x + 1)} />}
      {children}
    </div>
  );
}
/** The middle of a scene, small, for picking one. */
export const Thumb = ({ scene }: { scene: Scene }) => <svg viewBox="300 40 400 210" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><Land scene={scene} time="day" /></svg>;

/** What a house's surroundings are like, drawn from what the planner said. Shown until there are real pictures, and it says so. */
export function AroundArt({ around, scene = "harbor", children }: { around: StayFacts["around"]; scene?: Scene; /** What's in front of the house. */ children?: ReactNode }) {
  const label = { town: "a house in a row on a street", edge: "a house at the edge of a town", alone: "a house on its own", unknown: "a house in fog" }[around];
  const kind = LANDS[scene] ? scene : "harbor";
  const [far, near, open] = ({
    harbor: ["#cfe8ee", "#7fb0ac", "#6fa571"], mountains: ["#d5e9f2", "#8fb0bd", "#4f7f5f"], beach: ["#cfeaf0", "#3d97a8", "#ecd3a2"],
    city: ["#d9ecf2", "#a9c6d1", "#6fa571"], lake: ["#d3ebe6", "#5a8f7c", "#6fa571"], desert: ["#f6dcc0", "#c4866a", "#d9a873"], jungle: ["#d8eee2", "#4f9468", "#3f7a55"],
  } as const)[kind];
  // How tall a neighbor is drawn here, next to 70 for a house along the harbor.
  const tall = { harbor: 1, mountains: 1.35, beach: 0.75, city: 1.5, lake: 0.9, desert: 0.9, jungle: 0.8 }[kind];
  const house = (x: number, w: number, h: number, paint: number, base: number) => <Building key={x} scene={kind} x={x} base={base} w={w} h={h * tall} paint={paint} />;
  return (
    <svg viewBox="0 0 390 230" role="img" aria-label={`An illustration of ${label}`}>
      <rect width="390" height="230" fill={far} /><path d="M0 120 C80 78 150 104 220 84 C290 66 340 90 390 78 V230 H0 Z" fill={near} />
      {around === "town" ? <><rect y="180" width="390" height="12" fill="#c9d2d4" /><rect y="192" width="390" height="38" fill="#4c5a60" /><path d="M0 211H390" stroke="#f5bd1f" strokeWidth="3" strokeDasharray="26 18" /></> : <path d="M0 176 C100 162 290 162 390 176 V230 H0 Z" fill={open} />}
      {around === "town" && [house(-20, 62, 68, 0, 180), house(60, 62, 76, 2, 180), house(262, 60, 70, 1, 180), house(340, 66, 78, 4, 180)]}
      {around === "edge" && <>{house(14, 40, 42, 2, 176)}{house(70, 40, 46, 0, 176)}{[[300, 70], [336, 92], [368, 62]].map(([x, h]) => <Plant key={x} scene={kind} x={x} y={182} h={h} />)}</>}
      {around === "alone" && [[24, 90], [58, 66], [92, 78], [296, 74], [332, 98], [368, 70]].map(([x, h]) => <Plant key={x} scene={kind} x={x} y={180} h={h} />)}
      {house(152, 76, around === "town" ? 76 : 70, 3, around === "town" ? 180 : 176)}
      {around === "unknown" && <rect width="390" height="230" fill="#dfe9ec" opacity=".82" />}
      {children}
    </svg>
  );
}

export const RoomArt = () => (
  <svg viewBox="0 0 390 230" role="img" aria-label="An illustration of a bedroom">
    <rect width="390" height="230" fill="#d7e8ea" /><rect y="176" width="390" height="54" fill="#b98a5e" /><rect x="42" y="34" width="84" height="84" fill="#8fc7d6" stroke="#fff" strokeWidth="7" /><path d="M84 34V118M42 76H126" stroke="#fff" strokeWidth="5" />
    <path d="M160 84H338V150H160Z" fill="#7b5233" /><rect x="172" y="112" width="70" height="32" rx="8" fill="#fff" /><rect x="256" y="112" width="70" height="32" rx="8" fill="#fff" /><rect x="154" y="136" width="190" height="62" rx="8" fill="#c23b2a" /><rect x="154" y="136" width="190" height="16" fill="#e9eef0" /><path d="M164 198v14M334 198v14" stroke="#7b5233" strokeWidth="8" />
  </svg>
);
/** As many steps as there really are. */
export function StairsArt({ steps }: { steps: number | null }) {
  const n = Math.min(steps ?? 0, 24);
  const [w, h] = [Math.min(24, 300 / Math.max(n, 1)), Math.min(16, 170 / Math.max(n, 1))];
  return (
    <svg viewBox="0 0 390 230" role="img" aria-label={steps == null ? "An illustration of a front door" : `An illustration of ${steps} steps`}>
      <rect width="390" height="230" fill="#d7e8ea" /><rect y="206" width="390" height="24" fill="#b98a5e" />
      {n > 0 ? Array.from({ length: n }, (_, i) => <rect key={i} x={40 + i * w} y={206 - (i + 1) * h} width={390 - 40 - i * w} height={(i + 1) * h} fill={i % 2 ? "#b98a5e" : "#c99a6d"} />) : <><rect x="150" y="58" width="90" height="148" fill="#0d5566" stroke="#fff" strokeWidth="8" /><circle cx="224" cy="134" r="5" fill="#f5bd1f" /></>}
    </svg>
  );
}
