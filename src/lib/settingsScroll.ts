export function smoothSettingsWheel(scrollArea: HTMLElement): () => void {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const supportsOpenSelect = CSS.supports("selector(select:open)");
  let destination: number | null = null;

  const resetDestination = () => { destination = null; };
  const onWheel = (event: WheelEvent) => {
    if (reducedMotion.matches || !event.cancelable || event.ctrlKey || event.shiftKey || event.deltaX) return;
    if (event.target instanceof Element) {
      const dialog = event.target.closest("dialog[open]");
      if (dialog && !dialog.contains(scrollArea)) return;
      if (supportsOpenSelect && event.target.closest("select:open")) return;
    }

    const limit = scrollArea.scrollHeight - scrollArea.clientHeight;
    if (limit <= 0 || !event.deltaY) return;

    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? scrollArea.clientHeight : 1;
    // Somar o próximo passo ao destino evita perder passos enquanto a animação ainda está em curso.
    const next = (destination ?? scrollArea.scrollTop) + event.deltaY * unit;
    destination = Math.max(0, Math.min(limit, next));
    event.preventDefault();
    scrollArea.scrollTo({ top: destination, behavior: "smooth" });
  };

  scrollArea.addEventListener("wheel", onWheel, { passive: false });
  scrollArea.addEventListener("scrollend", resetDestination);
  scrollArea.addEventListener("pointerdown", resetDestination);
  scrollArea.addEventListener("keydown", resetDestination);
  return () => {
    scrollArea.removeEventListener("wheel", onWheel);
    scrollArea.removeEventListener("scrollend", resetDestination);
    scrollArea.removeEventListener("pointerdown", resetDestination);
    scrollArea.removeEventListener("keydown", resetDestination);
  };
}
