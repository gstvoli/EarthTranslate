export function revealWindow(
  elements: HTMLElement[],
  showWindow: () => Promise<unknown>,
): () => void {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const animations = reduceMotion ? [] : elements.map((element) => {
    const animation = element.animate(
      [
        { opacity: 0, transform: "translateY(8px) scale(.985)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 180, easing: "ease-out" },
    );
    // O WebView pode preparar o layout enquanto a janela ainda está oculta.
    animation.pause();
    animation.currentTime = 0;
    return animation;
  });

  let active = true;
  const cancel = () => {
    if (!active) return;
    active = false;
    animations.forEach((animation) => animation.cancel());
  };

  void showWindow().then(() => {
    if (active) animations.forEach((animation) => animation.play());
  }, cancel);

  return cancel;
}
