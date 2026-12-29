import DateTimePicker from "@react-native-community/datetimepicker";
import { View } from "react-native";
import { dayKey, asDate } from "../../../shared/dates.ts";
import { Btn, T } from "./kit.tsx";
import { space } from "./theme.ts";

/** A day, as "2027-07-10", with the iPhone's own calendar. DayField.web.tsx is the browser's. */
export function DayField({ label, value, min, onChange }: { label: string; value: string; min?: string; onChange: (day: string) => void }) {
  return (
    <View style={{ gap: space.s1, alignItems: "flex-start" }}>
      <T bold>{label}</T>
      {value
        ? <DateTimePicker mode="date" display="compact" value={asDate(value)} minimumDate={min ? asDate(min) : undefined} onChange={(_, d) => d && onChange(dayKey(d))} />
        : <Btn onPress={() => onChange(min || dayKey(new Date()))}>Pick a day</Btn>}
    </View>
  );
}
