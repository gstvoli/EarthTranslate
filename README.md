# EarthTranslate

Aplicativo de tradução rápida para Windows, em desenvolvimento. Abra o
tradutor por um atalho global, cole ou digite o texto e copie o resultado.

## Instalar

Baixe o instalador nas [GitHub Releases](https://github.com/gstvoli/EarthTranslate/releases/latest).
A edição instalada verifica [atualizações assinadas](docs/ATUALIZACOES.md)
ao iniciar.

## Uso rápido

1. Abra o modo padrão com `Ctrl+Alt+T` ou o compacto com `Ctrl+Alt+Q`.
2. Digite ou cole o texto. Escolha o idioma de entrada (ou **Detectar idioma**)
   e o de destino.
3. Pressione `Ctrl+Enter` para traduzir e `Ctrl+Shift+C` para copiar o resultado.

Use **Inverter idiomas** para trocar a direção. Se o resultado ainda
corresponder ao texto e aos idiomas selecionados, ele passa para a entrada.

`Esc` oculta a janela. Para encerrar o app, clique com o botão direito no
ícone da bandeja do Windows e escolha **Sair**.

## Configurações

- **Idiomas padrão:** entram em vigor ao encerrar e iniciar o app novamente.
  As mudanças feitas na tela de tradução valem para a sessão atual.
- **Provedores:** MyMemory é o padrão, sem chave de API e com limite de
  500 bytes por tradução. LibreTranslate e Google Cloud Translation usam
  chaves salvas separadamente e criptografadas pelo Windows. O texto é
  enviado ao provedor escolhido. Veja a [documentação dos provedores](docs/API.md).
- **Pronúncia e áudio offline:** instale uma voz Piper em **Vozes offline**.
  A pronúncia escrita aparece para textos de até três palavras no idioma de
  leitura configurado. Veja as [vozes disponíveis e licenças](docs/PIPER.md).
- **Personalização:** ajuste os atalhos, o tema e o comportamento ao fechar
  a janela.

## Desenvolvimento

O desktop usa **Tauri 2 e Rust**; a interface usa **React, TypeScript e Vite**.
As chaves são armazenadas em SQLite e o áudio offline usa Piper.

No Windows, instale Node.js 20+, Rust estável com o toolchain MSVC e os
[pré-requisitos do Tauri](https://v2.tauri.app/start/prerequisites/).
Na raiz do repositório:

```powershell
npm ci
npm run tauri:dev
```

Para gerar um pacote sem instalador, use `npm run package:portable`. O ZIP
`release/EarthTranslate-<versão>-portable.zip` contém o executável e é
atualizado manualmente.

Ícone [Right Left](https://fontawesome.com/icons/right-left?f=classic&s=solid)
do Font Awesome Free 6.7.2, © 2024 Fonticons, Inc.,
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
