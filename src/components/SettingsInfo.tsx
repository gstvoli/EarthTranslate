import { useRef } from "react";

export function SettingsInfo({ windows = true }: { windows?: boolean }) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button
        className="secondary-button info-button"
        type="button"
        aria-haspopup="dialog"
        aria-controls="settings-info-dialog"
        onClick={() => dialogRef.current?.showModal()}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v6" />
          <circle cx="12" cy="7.5" r=".8" fill="currentColor" stroke="none" />
        </svg>
        Info
      </button>
      <dialog
        className="settings-modal info-dialog"
        id="settings-info-dialog"
        aria-labelledby="settings-info-title"
        aria-modal="true"
        ref={dialogRef}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <div className="modal-heading">
          <h2 id="settings-info-title">Informações</h2>
          <button className="icon-button" type="button" aria-label="Fechar informações" onClick={() => dialogRef.current?.close()}>×</button>
        </div>
        {windows && (
          <>
            <section>
              <h3>Vozes e licenças</h3>
              <p>O Piper é GPL-3.0+. A voz japonesa é CC BY-NC-SA 4.0. A voz hebraica SASpeech usa uma base de dados com licença não comercial; consulte os termos antes de usar.</p>
            </section>
            <section>
              <h3>Bandeja do Windows</h3>
              <p>Ao minimizar, o app permanece na bandeja do Windows. Clique com o botão direito no ícone e escolha Sair para encerrá-lo.</p>
              <p>Em “Ao fechar a janela”, escolha entre manter o aplicativo na bandeja ou encerrá-lo.</p>
            </section>
          </>
        )}
        <section>
          <h3>Atalhos</h3>
          <p>Para alterar um atalho, clique no campo e pressione a nova combinação. Atalhos globais precisam de pelo menos uma tecla modificadora.</p>
        </section>
        <div className="info-dialog-actions">
          <button className="primary-button" type="button" onClick={() => dialogRef.current?.close()}>Entendi</button>
        </div>
      </dialog>
    </>
  );
}
