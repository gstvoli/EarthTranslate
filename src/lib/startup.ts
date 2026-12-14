export const startupReadyEvent = "earthtranslate:ui-ready";

/** Dois frames garantem uma oportunidade de pintura antes de revelar a interface. */
export function signalStartupReadyAfterPaint(): () => void {
  let secondFrame: number | undefined;
  const firstFrame = window.requestAnimationFrame(() => {
    secondFrame = window.requestAnimationFrame(() => {
      window.dispatchEvent(new Event(startupReadyEvent));
    });
  });
  return () => {
    window.cancelAnimationFrame(firstFrame);
    if (secondFrame !== undefined) window.cancelAnimationFrame(secondFrame);
  };
}
