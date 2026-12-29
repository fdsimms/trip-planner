import { SCENES, type Scene } from "../../shared/types.ts";
import { SCENE_NAMES, Thumb } from "./art.tsx";

/** What the drawing at the top of the trip shows. */
export const ScenePicker = ({ value, onChange }: { value: Scene; onChange: (v: Scene) => void }) => (
  <div className="field" role="group" aria-label="What kind of place is it?">
    <span className="label">What kind of place is it?</span>
    <div className="scenes">{SCENES.map((s) => <button type="button" key={s} aria-pressed={value === s} onClick={() => onChange(s)}><Thumb scene={s} />{SCENE_NAMES[s]}</button>)}</div>
  </div>
);
