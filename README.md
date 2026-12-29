# EarthTranslate

Aplicativo desktop para tradução rápida, acionado por um atalho global e usado por meio de um campo de texto próprio.

## Experiência-alvo

1. A pessoa pressiona `Ctrl+Alt+T` em qualquer aplicativo.
2. O EarthTranslate abre ou ganha foco.
3. A pessoa digita ou cola o texto a traduzir.
4. A tradução aparece rapidamente, com opção de cópia.

## Stack proposta

- **Tauri 2**: aplicativo desktop leve, com binários nativos.
- **React + TypeScript + Vite**: interface e estado da aplicação.
- **Rust**: integração com atalhos globais, área de transferência e APIs nativas.
- **Provedor de tradução intercambiável**: LibreTranslate para desenvolvimento; DeepL, Google Cloud Translation ou Azure Translator em produção.

Consulte [docs/PLANO_DE_ACAO.md](docs/PLANO_DE_ACAO.md) para o plano, riscos e marcos.

## Executar em desenvolvimento

Pré-requisitos no Windows: Node.js 20+, Rust estável com o toolchain MSVC e as dependências do [Tauri para Windows](https://v2.tauri.app/start/prerequisites/).

```bash
npm install
npm run tauri:dev
```

Por padrão, o MVP utiliza o **MyMemory**, que não requer chave de API. O limite gratuito é de 5.000 caracteres por dia e 500 bytes por tradução. LibreTranslate e **Google Cloud Translation** também estão disponíveis como provedores com chave. Cada chave é gravada separadamente no banco SQLite local, criptografada com a conta do Windows.

Consulte [docs/API.md](docs/API.md) para o contrato de chamada ao serviço de tradução.

Hebraico está disponível como idioma de entrada e de saída nos modos padrão e
compacto, com texto da direita para a esquerda. Para ouvir o original ou a
tradução em hebraico, instale a voz **Hebraico (Israel)** em **Configurações →
Vozes offline**. Veja os termos de uso em [docs/PIPER.md](docs/PIPER.md).

A edição instalada no Windows verifica e instala atualizações assinadas do GitHub na inicialização. Consulte [docs/ATUALIZACOES.md](docs/ATUALIZACOES.md) para o processo de publicação e as diferenças da versão portátil.

A abertura exibe uma animação de carregamento no tema salvo, antes de carregar
a interface React. O fundo nativo também é escuro para evitar o flash branco
do WebView. A interface é revelada após a primeira renderização, sem espera
artificial por rede ou vozes; falhas de inicialização oferecem **Tentar novamente**.

Botões, listas e a janela de configurações têm transições curtas, e a tradução
exibe um indicador animado enquanto aguarda o provedor. Ao salvar, a confirmação
**Configurações salvas.** aparece com animação e desaparece após cinco segundos
ou ao clicar em fechar. As animações respeitam a preferência
de movimento reduzido do sistema; WebViews antigos mantêm os seletores nativos
convencionais quando não suportam a personalização das listas.

### Pacote portátil

Para gerar uma versão sem instalador, execute:

```bash
npm run package:portable
```

O arquivo `release/EarthTranslate-<versão>-portable.zip` conterá apenas o executável. Extraia-o em uma pasta permanente e execute-o diretamente; não é necessário desinstalar a versão anterior a cada teste.

## Atalhos iniciais

| Atalho | Ação |
| --- | --- |
| `Ctrl+Alt+T` | Mostrar, focar ou ocultar o EarthTranslate |
| `Ctrl+Alt+Q` | Abrir a tradução rápida ou ocultar a janela se ela já estiver no modo compacto |
| `Ctrl+Enter` | Traduzir o texto digitado |
| `Ctrl+Alt+G` | Alternar o idioma de destino |
| `Esc` | Ocultar a janela |

O atalho global deverá ser configurável e detectar conflitos com o sistema ou outros aplicativos.
A janela é dimensionada antes de aparecer ao abrir os modos padrão e compacto.
Ao reexibir a janela pela bandeja ou pelos atalhos, o conteúdo entra com uma
transição curta, respeitando a preferência de movimento reduzido do sistema.
O modo compacto também exibe os nomes completos dos idiomas.
Ao abrir a tradução rápida, o campo começa vazio e respostas pendentes da tela
anterior são descartadas.

Use **Inverter idiomas** para trocar a entrada e o destino. No modo padrão, o
botão fica entre os painéis de texto; no compacto, entre os seletores de idioma.
Se a tradução exibida for do texto atual e desses idiomas, ela passa para a
entrada. Clique em **Traduzir** para pedir a tradução na nova direção. Com
**Detectar idioma**, traduza primeiro ou selecione o idioma de entrada
manualmente.

Ícone [Right Left](https://fontawesome.com/icons/right-left?f=classic&s=solid) do Font Awesome Free 6.7.2, © 2024 Fonticons, Inc., [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Configurações

A página de configurações tem rolagem suave, respeitando a preferência de
movimento reduzido do sistema. **Tab** navega pelo diálogo; **Esc** cancela e
volta ao botão de configurações.

A tela de configurações permitirá:

- Escolher se fechar a janela mantém o app na bandeja do Windows ou encerra o app.
- Definir seu idioma de leitura para a pronúncia aproximada do original e da tradução
  (por padrão, idioma/região do Windows).
- Alterar o atalho global de mostrar/ocultar a aplicação.
- Definir atalhos internos para traduzir, copiar o resultado e ocultar a janela.
- Validar combinações inválidas ou já utilizadas.
- Restaurar os atalhos padrão.
- Escolher idiomas padrão e o provedor de tradução.

Os idiomas padrão de entrada e destino só são aplicados ao iniciar o app.
Alterar ou inverter os idiomas na tela de tradução afeta apenas a sessão atual,
inclusive ao alternar entre os modos padrão e compacto. Para aplicar novos
padrões, encerre o app e abra novamente.

Os idiomas de entrada e saída não ficam iguais: escolher uma entrada igual à
saída avança a saída; escolher uma saída igual à entrada recua a entrada.
A regra vale nos dois modos e nas configurações. Na entrada, a opção anterior
a Português é **Detectar idioma**; na saída, após Hebraico a lista volta a Português.

Minimizar mantém o aplicativo na bandeja do Windows. Clique no ícone para abrir
novamente ou clique com o botão direito e escolha **Sair** para encerrá-lo. O
Windows pode colocar o ícone na área de ícones ocultos, acessível pela seta da
barra de tarefas.

## Estrutura planejada

```text
src/                 # Interface React
src-tauri/           # Núcleo Rust e integrações nativas
docs/                # Produto, arquitetura e decisões
tests/               # Testes automatizados
```
