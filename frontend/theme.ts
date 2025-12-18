import { Dimensions } from "react-native";

export const { width: SCREEN_WIDTH } = Dimensions.get("window");
export const VIDEO_HEIGHT = SCREEN_WIDTH * (9 / 16);

export const COLORS = {
  bg: "#09090b",
  surface: "#18181b",
  surfaceHighlight: "#27272a",
  primary: "#bef264",
  primaryDim: "rgba(190, 242, 100, 0.1)",
  primaryGlow: "rgba(190, 242, 100, 0.4)",
  accent: "#f43f5e",
  text: "#FFFFFF",
  textDim: "#a1a1aa",
  border: "#3f3f46",
  ribbon: "rgba(190, 242, 100, 0.2)",
  ribbonBorder: "#bef264",
} as const;


