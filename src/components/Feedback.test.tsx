import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BusyLabel, StatusToast, TranslationLoading } from "./Feedback";
import styles from "../styles.css?raw";

describe("indicadores e mensagens da interface", () => {
  it("mostra um indicador decorativo sem ocultar o texto do botão", () => {
    const markup = renderToStaticMarkup(<BusyLabel>Traduzindo...</BusyLabel>);
    expect(markup).toContain('class="loading-spinner" aria-hidden="true"');
    expect(markup).toContain("<span>Traduzindo...</span>");
  });

  it("anuncia a tradução carregando nos modos padrão e compacto", () => {
    for (const compact of [false, true]) {
      const markup = renderToStaticMarkup(<TranslationLoading compact={compact} />);
      expect(markup).toContain('role="status" aria-live="polite"');
      expect(markup).toContain("Traduzindo...");
      expect(markup).toContain('class="translation-skeleton" aria-hidden="true"');
      expect(markup).not.toContain("<output");
      expect(markup.includes("translation-loading-compact")).toBe(compact);
    }
  });

  it("mostra confirmação acessível com opção de fechar, sem mover o foco", () => {
    const markup = renderToStaticMarkup(
      <StatusToast message="Configurações salvas." visible onDismiss={() => {}} />,
    );
    expect(markup).toContain("Configurações salvas.");
    expect(markup).toContain('role="status" aria-live="polite" aria-atomic="true"');
    expect(markup).toContain('type="button" aria-label="Fechar mensagem"');
    expect(markup.toLowerCase()).not.toContain("autofocus");
    expect(markup).not.toContain('class="status-toast" hidden');
  });

  it("mantém o conteúdo durante a saída sem permitir interação", () => {
    const markup = renderToStaticMarkup(
      <StatusToast message="Configurações salvas." visible={false} onDismiss={() => {}} />,
    );
    expect(markup).toContain('class="status-toast" hidden="" inert=""');
    expect(markup).toContain("Configurações salvas.");
  });

  it("anima seletores nativos sem remover a alternativa para WebViews antigos", () => {
    expect(styles).toContain("@supports (appearance: base-select)");
    expect(styles).toContain("select:open::picker(select)");
    expect(styles).toContain("@starting-style");
    expect(styles).toContain("overlay 160ms allow-discrete");
  });

  it("limita movimento quando o sistema pede animações reduzidas", () => {
    const reducedMotion = styles.slice(styles.lastIndexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reducedMotion).toContain("animation-iteration-count: 1 !important");
    expect(reducedMotion).toContain("animation-delay: 0ms !important");
    expect(reducedMotion).toContain("select::picker(select)");
    expect(reducedMotion).toContain("transition-duration: .01ms !important");
  });
});
