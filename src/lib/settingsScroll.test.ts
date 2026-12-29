import { afterEach, describe, expect, it, vi } from "vitest";
import { smoothSettingsWheel } from "./settingsScroll";

function makeScrollArea() {
  const motion = { matches: false };
  vi.stubGlobal("window", { matchMedia: () => motion });
  vi.stubGlobal("CSS", { supports: () => true });
  vi.stubGlobal("Element", class {});
  vi.stubGlobal("WheelEvent", { DOM_DELTA_LINE: 1, DOM_DELTA_PAGE: 2 });
  const area = Object.assign(new EventTarget(), {
    scrollHeight: 500,
    clientHeight: 200,
    scrollTop: 0,
    scrollTo: vi.fn(),
  });
  const dispose = smoothSettingsWheel(area as unknown as HTMLElement);

  function wheel(deltaY: number, deltaMode = 0, target?: Element) {
    const event = Object.assign(new Event("wheel", { cancelable: true }), { deltaY, deltaMode });
    if (target) Object.defineProperty(event, "target", { value: target });
    area.dispatchEvent(event);
    return event.defaultPrevented;
  }

  return { area, dispose, motion, wheel };
}

afterEach(() => vi.unstubAllGlobals());

describe("rolagem suave nas configurações", () => {
  it("acumula a roda durante a animação e respeita os limites da área", () => {
    const { area, dispose, wheel } = makeScrollArea();

    expect(wheel(100)).toBe(true);
    expect(area.scrollTo).toHaveBeenLastCalledWith({ top: 100, behavior: "smooth" });
    wheel(5, 1);
    expect(area.scrollTo).toHaveBeenLastCalledWith({ top: 180, behavior: "smooth" });
    wheel(1, 2);
    expect(area.scrollTo).toHaveBeenLastCalledWith({ top: 300, behavior: "smooth" });

    area.scrollTop = 20;
    area.dispatchEvent(new Event("scrollend"));
    wheel(-5);
    expect(area.scrollTo).toHaveBeenLastCalledWith({ top: 15, behavior: "smooth" });
    dispose();
    expect(wheel(100)).toBe(false);
  });

  it("preserva a rolagem nativa com movimento reduzido ou sem conteúdo excedente", () => {
    const { area, dispose, motion, wheel } = makeScrollArea();
    motion.matches = true;
    expect(wheel(100)).toBe(false);
    motion.matches = false;
    area.scrollHeight = area.clientHeight;
    expect(wheel(100)).toBe(false);
    expect(area.scrollTo).not.toHaveBeenCalled();
    dispose();
  });

  it("rola o diálogo de configurações sem capturar a roda de um diálogo aninhado", () => {
    const { area, dispose, wheel } = makeScrollArea();
    const settingsDialog = { contains: (element: unknown) => element === area };
    const infoDialog = { contains: () => false };
    const targetIn = (dialog: typeof settingsDialog) => Object.assign(new Element(), {
      closest: (selector: string) => selector === "dialog[open]" ? dialog : null,
    });

    expect(wheel(100, 0, targetIn(settingsDialog))).toBe(true);
    expect(wheel(100, 0, targetIn(infoDialog))).toBe(false);
    expect(area.scrollTo).toHaveBeenCalledTimes(1);
    dispose();
  });
});
