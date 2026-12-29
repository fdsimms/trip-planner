import { useColorScheme } from "react-native";

// The colors, space and type of web/src/styles.css. Yellow is "for you", and one main button to a screen.
const light = { ground: "#ffffff", ink: "#13262d", soft: "#48606a", line: "#d5dee1", gray: "#eef3f4", sea: "#0d5566", onSea: "#ffffff", sun: "#f5bd1f", onSun: "#13262d", flag: "#fdf0c8", bad: "#b02f20", field: "#7c9099" };
const dark: typeof light = { ...light, ground: "#0f1d23", ink: "#eef4f5", soft: "#a9bdc4", line: "#2b4048", gray: "#1b2d35", sea: "#8fd0de", onSea: "#0b2028", flag: "#4a3b0e", bad: "#ff9d8f" };
export const useColors = () => (useColorScheme() === "dark" ? dark : light);

export const space = { s1: 4, s2: 8, s3: 12, s4: 16, s6: 24, s8: 32 } as const;
export const size = { small: 16, body: 18, big: 22, title: 31 } as const;
export const font = { regular: "AtkinsonHyperlegible_400Regular", bold: "AtkinsonHyperlegible_700Bold" } as const;
export const radius = 12;
