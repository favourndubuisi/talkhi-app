import { useColorScheme } from "react-native";

export type AppTheme = {
  mode: "light" | "dark";
  background: string;
  card: string;
  cardSoft: string;
  text: string;
  subtext: string;
  border: string;
  primary: string;
  primarySoft: string;
  danger: string;
  white: string;
  input: string;
  badge: string;
  mutedBanner: string;
  shadow: string;
};

const lightTheme: AppTheme = {
  mode: "light",
  background: "#FFFFFF",
  card: "#FFFFFF",
  cardSoft: "#F9FAFB",
  text: "#111827",
  subtext: "#6B7280",
  border: "#E5E7EB",
  primary: "#128C7E",
  primarySoft: "#D1FAE5",
  danger: "#DC2626",
  white: "#FFFFFF",
  input: "#F9FAFB",
  badge: "#128C7E",
  mutedBanner: "#FEF2F2",
  shadow: "rgba(0,0,0,0.08)",
};

const darkTheme: AppTheme = {
  mode: "dark",
  background: "#0B141A",
  card: "#111B21",
  cardSoft: "#1F2C34",
  text: "#E9EDEF",
  subtext: "#8696A0",
  border: "#222E35",
  primary: "#25D366",
  primarySoft: "#1D3A2F",
  danger: "#F87171",
  white: "#FFFFFF",
  input: "#202C33",
  badge: "#25D366",
  mutedBanner: "#2A1A1A",
  shadow: "rgba(0,0,0,0.35)",
};

export function getTheme(mode?: "light" | "dark" | null): AppTheme {
  if (mode === "dark") return darkTheme;
  return lightTheme;
}

export function useAppTheme(): AppTheme {
  const scheme = useColorScheme();
  return getTheme(scheme === "dark" ? "dark" : "light");
}
