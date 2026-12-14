import { afterEach, describe, expect, it, vi } from "vitest";
import { signalStartupReadyAfterPaint, startupReadyEvent } from "./startup";
import { themes } from "./themes";
import bootstrap from "../../public/startup.js?raw";
import html from "../../index.html?raw";
import config from "../../src-tauri/tauri.conf.json";

class StartupElement extends EventTarget {
  attributes = new Map<string, string>();
  classes = new Set<string>();
  classList = { add: (name: string) => { this.classes.add(name); } };
  hidden = true;
  textContent = "";
  remove = vi.fn();
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  removeAttribute(name: string) { this.attributes.delete(name); }
}

function startBootstrap(settings = "{}") {
  const elements = {
    "startup-splash": new StartupElement(),
    root: new StartupElement(),
    "startup-message": new StartupElement(),
    "startup-retry": new StartupElement(),
  };
  elements.root.setAttribute("inert", "");
  elements.root.setAttribute("aria-hidden", "true");
  const reload = vi.fn();
  const browser = Object.assign(new EventTarget(), {
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    localStorage: { getItem: () => settings },
    location: { reload },
  });
  const document = {
    getElementById: (id: keyof typeof elements) => elements[id],
  };
  // Executa o mesmo script independente que roda antes de carregar o bundle React.
  new Function("window", "document", bootstrap)(browser, document);
  return { browser, elements, reload };
}

function frameScheduler() {
  let nextId = 0;
  const frames = new Map<number, FrameRequestCallback>();
  const browser = Object.assign(new EventTarget(), {
    requestAnimationFrame: (callback: FrameRequestCallback) => {
      frames.set(++nextId, callback);
      return nextId;
    },
    cancelAnimationFrame: (id: number) => { frames.delete(id); },
  });
  vi.stubGlobal("window", browser);
  return {
    browser,
    step: () => {
      const callbacks = [...frames.values()];
      frames.clear();
      callbacks.forEach((callback) => callback(0));
    },
  };
}

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("carregamento inicial", () => {
  it("oferece splash e estilos antes do React, com fundo nativo escuro", () => {
    expect(html.indexOf("<style>")).toBeLessThan(html.indexOf("<body>"));
    expect(html.indexOf('id="startup-splash"')).toBeLessThan(html.indexOf('id="root"'));
    expect(html.indexOf('src="/startup.js"')).toBeLessThan(html.indexOf('src="/src/main.tsx"'));
    expect(html).toContain("prefers-reduced-motion: reduce");
    expect(config.app.windows.find((window) => window.label === "main")?.backgroundColor)
      .toBe("#0a1715");
  });

  it("aplica os seis temas sem depender do bundle principal", () => {
    vi.useFakeTimers();
    for (const { value } of themes) {
      const { elements } = startBootstrap(JSON.stringify({ theme: value }));
      expect(elements["startup-splash"].attributes.get("data-theme")).toBe(value);
      if (value !== "earth") expect(html).toContain(`[data-theme="${value}"]`);
    }
    expect(startBootstrap("{").elements["startup-splash"].attributes.has("data-theme")).toBe(false);
  });

  it("revela a UI, remove o splash e cancela a recuperação após a renderização", () => {
    vi.useFakeTimers();
    const { browser, elements } = startBootstrap();
    expect(elements.root.attributes.has("inert")).toBe(true);
    browser.dispatchEvent(new Event(startupReadyEvent));
    expect(elements.root.attributes.has("inert")).toBe(false);
    expect(elements.root.attributes.has("aria-hidden")).toBe(false);
    expect(elements["startup-splash"].classes.has("is-ready")).toBe(true);
    vi.advanceTimersByTime(180);
    expect(elements["startup-splash"].remove).toHaveBeenCalledOnce();
    browser.dispatchEvent(new Event("error"));
    vi.advanceTimersByTime(15000);
    expect(elements["startup-splash"].classes.has("startup-failed")).toBe(false);
  });

  it("permite tentar novamente quando o JavaScript falha", () => {
    vi.useFakeTimers();
    const { browser, elements, reload } = startBootstrap();
    browser.dispatchEvent(new Event("error"));
    expect(elements["startup-retry"].hidden).toBe(false);
    expect(elements["startup-message"].textContent).toContain("Não foi possível iniciar");
    elements["startup-retry"].dispatchEvent(new Event("click"));
    expect(reload).toHaveBeenCalledOnce();
  });

  it("não prende o usuário num carregamento sem fim e aceita uma inicialização tardia", () => {
    vi.useFakeTimers();
    const { browser, elements } = startBootstrap();
    vi.advanceTimersByTime(15000);
    expect(elements["startup-retry"].hidden).toBe(false);
    expect(elements["startup-message"].textContent).toContain("demorando");
    browser.dispatchEvent(new Event(startupReadyEvent));
    vi.advanceTimersByTime(180);
    expect(elements.root.attributes.has("inert")).toBe(false);
    expect(elements["startup-splash"].remove).toHaveBeenCalledOnce();
  });

  it("aguarda dois frames antes de sinalizar que a UI pode ser mostrada", () => {
    const { browser, step } = frameScheduler();
    const ready = vi.fn();
    browser.addEventListener(startupReadyEvent, ready);
    signalStartupReadyAfterPaint();
    step();
    expect(ready).not.toHaveBeenCalled();
    step();
    expect(ready).toHaveBeenCalledOnce();
  });

  it("cancela o sinal quando o componente desmonta ou o StrictMode reinicia o efeito", () => {
    const { browser, step } = frameScheduler();
    const ready = vi.fn();
    browser.addEventListener(startupReadyEvent, ready);
    const cancel = signalStartupReadyAfterPaint();
    step();
    cancel();
    step();
    expect(ready).not.toHaveBeenCalled();
    signalStartupReadyAfterPaint();
    step();
    step();
    expect(ready).toHaveBeenCalledOnce();
  });
});
