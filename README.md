# EarthTranslate

Aplicativo de tradução rápida em desenvolvimento. Abra o
tradutor por um atalho global, cole ou digite o texto e copie o resultado.
Disponível para Windows, com builds de teste para Linux e macOS.

## Instalar

Baixe o instalador nas [GitHub Releases](https://github.com/gstvoli/EarthTranslate/releases/latest).
A edição instalada verifica [atualizações assinadas](docs/ATUALIZACOES.md)
ao iniciar.

No [GitHub Actions](https://github.com/gstvoli/EarthTranslate/actions/workflows/desktop-builds.yml),
os builds de teste geram um `.deb` para Ubuntu 24.04 x64 e um `.app` universal
para macOS (Intel e Apple Silicon), sem notarização. Piper e atualizações
automáticas estão disponíveis no Windows.

## Uso rápido

1. Abra o modo padrão com `Ctrl+Alt+T` ou o compacto com `Ctrl+Alt+Q`.
2. Digite ou cole o texto. Escolha o idioma de entrada (ou **Detectar idioma**)
   e o de destino.
3. Pressione `Ctrl+Enter` para traduzir e `Ctrl+Shift+C` para copiar o resultado.

Use **Inverter idiomas** para trocar a direção. Com texto na entrada, traduza-o
primeiro: a tradução passa para a entrada e o texto original passa para o
resultado. Se você editar o texto ou mudar os idiomas, traduza novamente antes
de inverter.

No Linux e no macOS, use também o botão na barra da janela para alternar os
modos. No Linux Wayland, abra pelo menu do sistema: os atalhos globais estão
disponíveis no X11. `Esc` minimiza a janela no Linux e no macOS; no Windows,
oculta na bandeja, onde você também pode escolher **Sair**.

## Configurações

- **Idiomas padrão:** entram em vigor ao encerrar e iniciar o app novamente.
  As mudanças feitas na tela de tradução valem para a sessão atual.
- **Provedores:** MyMemory é o padrão, sem chave de API e com limite de
  500 bytes por tradução. LibreTranslate e Google Cloud Translation usam
  chaves guardadas separadamente no armazenamento seguro do sistema. O texto é
  enviado ao provedor escolhido. Veja a [documentação dos provedores](docs/API.md).
- **Pronúncia e áudio offline (Windows):** instale uma voz Piper em **Vozes offline**.
  A pronúncia escrita aparece para textos de até três palavras no idioma de
  leitura configurado. Veja as [vozes disponíveis e licenças](docs/PIPER.md).
- **Personalização:** ajuste os atalhos, o tema e o comportamento ao fechar
  a janela.

## Desenvolvimento

O desktop usa **Tauri 2 e Rust**; a interface usa **React, TypeScript e Vite**.
O áudio offline usa Piper. As chaves usam SQLite com DPAPI no Windows,
Chaves do macOS ou Secret Service no Linux.

Instale Node.js 20+, Rust estável e os
[pré-requisitos do Tauri](https://v2.tauri.app/start/prerequisites/) para o seu
sistema. No Linux, instale também `libdbus-1-dev` para compilar. Na raiz:

```powershell
npm ci
npm run tauri:dev
```

No Windows, use `npm run package:portable` para gerar um pacote sem instalador. O ZIP
`release/EarthTranslate-<versão>-portable.zip` contém o executável e é
atualizado manualmente.

Ícone [Right Left](https://fontawesome.com/icons/right-left?f=classic&s=solid)
do Font Awesome Free 6.7.2, © 2024 Fonticons, Inc.,
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
