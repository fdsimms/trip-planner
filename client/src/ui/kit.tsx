import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, type TextInputProps, type TextProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { font, radius, size, space, useColors } from "./theme.ts";

type Words = TextProps & { soft?: boolean; bold?: boolean; small?: boolean };
export function T({ soft, bold, small, style, ...rest }: Words) {
  const c = useColors();
  return <Text {...rest} style={[{ color: soft ? c.soft : c.ink, fontFamily: bold ? font.bold : font.regular, fontSize: small ? size.small : size.body, lineHeight: small ? 23 : 26 }, style]} />;
}
export const Title = ({ children }: { children: ReactNode }) => <T bold accessibilityRole="header" style={{ fontSize: size.title, lineHeight: 36 }}>{children}</T>;
export const Heading = ({ children }: { children: ReactNode }) => <T bold accessibilityRole="header" style={{ fontSize: size.big, lineHeight: 28 }}>{children}</T>;

export function Page({ children }: { children: ReactNode }) {
  const c = useColors(), inset = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.ground }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ width: "100%", maxWidth: 632, alignSelf: "center", paddingHorizontal: space.s4, paddingTop: inset.top + space.s6, paddingBottom: inset.bottom + space.s8, gap: space.s6 }}>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** A button that shows it's working and can't be pressed twice meanwhile. */
export function Btn({ children, onPress, kind = "plain", disabled }: { children: string; onPress: () => unknown; kind?: "plain" | "main" | "ghost"; disabled?: boolean }) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const off = disabled || busy;
  const ghost = kind === "ghost";
  const color = off && !busy ? c.soft : ghost ? c.sea : kind === "main" ? c.onSun : c.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={async () => { const r = onPress(); if (r instanceof Promise) { setBusy(true); try { await r; } finally { if (here.current) setBusy(false); } } }}
      style={({ pressed }) => [
        { minHeight: ghost ? 44 : 52, justifyContent: "center", alignItems: ghost ? "flex-start" : "center", opacity: pressed ? 0.7 : 1 },
        ghost ? { alignSelf: "flex-start" } : { paddingHorizontal: space.s4, borderRadius: radius, backgroundColor: kind === "main" && (!off || busy) ? c.sun : c.gray },
      ]}>
      {busy ? <ActivityIndicator color={color} /> : <T bold={!ghost} style={{ color, textDecorationLine: ghost ? "underline" : "none" }}>{children}</T>}
    </Pressable>
  );
}

export function Field({ label, optional, hint, multiline, ...rest }: TextInputProps & { label: string; optional?: boolean; hint?: string }) {
  const c = useColors();
  return (
    <View style={{ gap: space.s1 }}>
      <T bold>{label}{optional && <T soft> (optional)</T>}</T>
      <TextInput
        {...rest}
        multiline={multiline}
        accessibilityLabel={label}
        placeholderTextColor={c.soft}
        style={{ minHeight: multiline ? 104 : 52, padding: space.s3, borderWidth: 1.5, borderColor: c.field, borderRadius: radius, color: c.ink, fontFamily: font.regular, fontSize: size.body, textAlignVertical: multiline ? "top" : "center" }}
      />
      {hint && <T soft small>{hint}</T>}
    </View>
  );
}

/** One choice out of a few, all in sight. */
export function Choice<V extends string>({ label, value, options, onChange }: { label: string; value: V | undefined; options: readonly (readonly [V, string])[]; onChange: (v: V) => void }) {
  const c = useColors();
  return (
    <View style={{ gap: space.s1 }}>
      <T bold>{label}</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s2 }}>
        {options.map(([v, text]) => (
          <Pressable key={v} accessibilityRole="button" accessibilityState={{ selected: value === v }} onPress={() => onChange(v)}
            style={{ flexGrow: 1, flexBasis: 130, minHeight: 48, justifyContent: "center", alignItems: "center", paddingHorizontal: space.s3, borderRadius: radius, borderWidth: 1.5, borderColor: value === v ? c.sea : c.line, backgroundColor: value === v ? c.sea : "transparent" }}>
            <T bold={value === v} style={value === v ? { color: c.onSea } : undefined}>{text}</T>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** What went wrong, where it happened. */
export function Wrong({ children }: { children: string }) {
  const c = useColors();
  if (!children) return null;
  return <View accessibilityRole="alert" style={{ backgroundColor: c.flag, borderRadius: radius, padding: space.s3 }}><T>{children}</T></View>;
}
export const Loading = () => <Page><ActivityIndicator accessibilityLabel="Loading" /></Page>;
