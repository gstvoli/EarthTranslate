import type { ReactNode } from "react";

export function BusyLabel({ children }: { children: ReactNode }) {
  return (
    <span className="busy-label">
      <span className="loading-spinner" aria-hidden="true" />
      <span>{children}</span>
    </span>
  );
}

export function TranslationLoading({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`translation-loading${compact ? " translation-loading-compact" : ""}`} role="status" aria-live="polite">
      <BusyLabel>Traduzindo...</BusyLabel>
      <div className="translation-skeleton" aria-hidden="true">
        <span />
        <span />
        {!compact && <span />}
      </div>
    </div>
  );
}

export function StatusToast({ message, visible, onDismiss }: { message: string; visible: boolean; onDismiss: () => void }) {
  return (
    <div className="status-toast" hidden={!visible} {...(!visible && { inert: "" })}>
      <svg className="toast-check" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="m8 12 2.5 2.5L16 9" />
      </svg>
      <span role="status" aria-live="polite" aria-atomic="true">{message}</span>
      <button className="icon-button toast-dismiss" type="button" aria-label="Fechar mensagem" onClick={onDismiss}>×</button>
    </div>
  );
}
