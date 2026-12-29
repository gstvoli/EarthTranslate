import { afterEach, describe, expect, it, vi } from "vitest";
import { revealWindow } from "./windowReveal";

function makeElement() {
  const animation = { pause: vi.fn(), play: vi.fn(), cancel: vi.fn(), currentTime: null };
  const animate = vi.fn(() => animation);
  return { animation, element: { animate } as unknown as HTMLElement, animate };
}

function setReducedMotion(matches: boolean) {
  vi.stubGlobal("window", { matchMedia: () => ({ matches }) });
}

afterEach(() => vi.unstubAllGlobals());

describe("reexibição da janela", () => {
  it("aguarda a confirmação da janela antes de animar o conteúdo e o diálogo aberto", async () => {
    setReducedMotion(false);
    const shell = makeElement();
    const dialog = makeElement();
    let confirm!: () => void;
    const showWindow = vi.fn(() => new Promise<void>((resolve) => { confirm = resolve; }));
    revealWindow([shell.element, dialog.element], showWindow);

    expect(showWindow).toHaveBeenCalledOnce();
    for (const { animation } of [shell, dialog]) {
      expect(animation.pause).toHaveBeenCalledOnce();
      expect(animation.currentTime).toBe(0);
      expect(animation.play).not.toHaveBeenCalled();
    }

    confirm();
    await Promise.resolve();
    expect(shell.animation.play).toHaveBeenCalledOnce();
    expect(dialog.animation.play).toHaveBeenCalledOnce();
  });

  it("cancela a animação antiga e mantém o mesmo elemento para a próxima abertura", async () => {
    setReducedMotion(false);
    const shell = makeElement();
    let confirm!: () => void;
    const cancel = revealWindow([shell.element], () => new Promise<void>((resolve) => { confirm = resolve; }));
    cancel();
    confirm();
    await Promise.resolve();
    expect(shell.animation.cancel).toHaveBeenCalledOnce();
    expect(shell.animation.play).not.toHaveBeenCalled();

    revealWindow([shell.element], () => Promise.resolve());
    await Promise.resolve();
    expect(shell.animate).toHaveBeenCalledTimes(2);
    expect(shell.animation.play).toHaveBeenCalledOnce();
  });

  it("exibe a janela sem animação com movimento reduzido", () => {
    setReducedMotion(true);
    const { element, animate } = makeElement();
    const showWindow = vi.fn(() => Promise.resolve());
    revealWindow([element], showWindow);

    expect(showWindow).toHaveBeenCalledOnce();
    expect(animate).not.toHaveBeenCalled();
  });

  it("remove o efeito de entrada se houver falha ao exibir a janela", async () => {
    setReducedMotion(false);
    const { element, animation } = makeElement();
    revealWindow([element], () => Promise.reject(new Error("janela indisponível")));
    await Promise.resolve();

    expect(animation.cancel).toHaveBeenCalledOnce();
    expect(animation.play).not.toHaveBeenCalled();
  });
});
