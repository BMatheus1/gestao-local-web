import type { CSSProperties } from "react";
import presets from "./theme-presets.json";
type Business = { primary: string; secondary: string; theme_id: string };
export const themes = presets;
export const themeStyles = [
  "Todos",
  "Neutros",
  "Elegantes",
  "Suaves",
  "Modernos",
];
type RGB = [number, number, number];
function rgb(hex: string): RGB {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return [23, 92, 211];
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
}
function hex(color: RGB) {
  return (
    "#" + color.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")
  );
}
export function mix(a: string, b: string, ratio: number) {
  const x = rgb(a),
    y = rgb(b);
  return hex(x.map((n, i) => n * (1 - ratio) + y[i] * ratio) as RGB);
}
function luminance(color: string) {
  const c = rgb(color).map((n) => {
    const s = n / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
}
export const isDarkPreset=(p:{surface:string})=>luminance(p.surface)<0.3;
export function contrast(a: string, b: string) {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export function readableAccent(color: string, surface: string) {
  if (contrast(color, surface) >= 4.5) return color;
  const target = luminance(surface) > 0.4 ? "#000000" : "#FFFFFF";
  for (let i = 1; i <= 20; i++) {
    const candidate = mix(color, target, i / 20);
    if (contrast(candidate, surface) >= 4.5) return candidate;
  }
  return target;
}
export function themeTokens(
  business: Pick<Business, "primary" | "secondary" | "theme_id">,
) {
  const preset = themes.find((t) => t.id === business.theme_id);
  const background = preset?.background ?? "#F8FAFC";
  const surface = preset?.surface ?? "#FFFFFF";
  const text = preset?.text ?? "#1D2939";
  const accent = readableAccent(business.primary, surface);
  const onAccent = contrast(accent, "#FFFFFF") >= 4.5 ? "#FFFFFF" : "#101828";
  return {
    primary: accent,
    secondary: readableAccent(business.secondary, surface),
    background,
    surface,
    text,
    onAccent,
    border: mix(surface, text, 0.13),
    muted: readableAccent(mix(surface, text, 0.57), surface),
    hover: mix(surface, accent, 0.09),
    selection: mix(surface, accent, 0.13),
    focus: accent,
    highlight: mix(surface, accent, 0.07),
  };
}
export function themeStyle(
  business: Pick<Business, "primary" | "secondary" | "theme_id">,
): CSSProperties {
  const t = themeTokens(business);
  return Object.fromEntries(
    Object.entries(t).map(([name, value]) => ["--theme-" + name, value]),
  ) as CSSProperties;
}
export function identityTheme(
  identity?: {
    palette?: string;
    theme?: string;
    accent?: string;
    secondary?: string;
  } | null,
) {
  const preset = themes.find((t) => t.id === identity?.palette) ?? themes[0];
  const base =
    identity?.theme === "dark" && !isDarkPreset(preset)
      ? themes.find((t) => t.id === "midnight-gold")!
      : preset;
  return themeStyle({
    theme_id: base.id,
    primary:
      identity?.accent ||
      (identity?.theme === "dark" && preset.id === "golden-white"
        ? base.primary
        : preset.primary),
    secondary: identity?.secondary || preset.secondary,
  });
}
