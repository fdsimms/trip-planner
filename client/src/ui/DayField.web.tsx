import { createElement } from "react";
import { View } from "react-native";
import { T } from "./kit.tsx";
import { font, radius, size, space, useColors } from "./theme.ts";

export function DayField({ label, value, min, onChange }: { label: string; value: string; min?: string; onChange: (day: string) => void }) {
  const c = useColors();
  return (
    <View style={{ gap: space.s1 }}>
      <T bold>{label}</T>
      {createElement("input", { type: "date", value, min: min || undefined, "aria-label": label, onChange: (e: { target: { value: string } }) => onChange(e.target.value),
        style: { minHeight: 52, padding: space.s3, borderWidth: 1.5, borderStyle: "solid", borderColor: c.field, borderRadius: radius, background: c.ground, color: c.ink, fontFamily: font.regular, fontSize: size.body } })}
    </View>
  );
}
