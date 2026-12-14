export const themes = [
  { value: "earth", label: "EarthTranslate (padrão)" },
  { value: "dracula", label: "Dracula" },
  { value: "nord", label: "Nord" },
  { value: "monokai", label: "Monokai" },
  { value: "one-dark", label: "One Dark" },
  { value: "solarized-dark", label: "Solarized Dark" },
] as const;

export type Theme = (typeof themes)[number]["value"];

export function normalizeTheme(value: unknown): Theme {
  return themes.find((theme) => theme.value === value)?.value ?? "earth";
}
