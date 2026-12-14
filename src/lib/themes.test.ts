import { describe, expect, it } from "vitest";
import { normalizeTheme, themes } from "./themes";

describe("temas", () => {
  it("oferece o tema original e cinco temas de IDE", () => {
    expect(themes).toHaveLength(6);
    expect(new Set(themes.map((theme) => theme.value)).size).toBe(6);
    for (const theme of themes) expect(normalizeTheme(theme.value)).toBe(theme.value);
  });

  it("usa o tema original para preferências antigas ou inválidas", () => {
    expect(normalizeTheme(undefined)).toBe("earth");
    expect(normalizeTheme("inexistente")).toBe("earth");
    expect(normalizeTheme(null)).toBe("earth");
  });
});
