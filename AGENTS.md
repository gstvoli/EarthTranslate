# EarthTranslate — instruções para agentes

## Validação e compilação

- Após qualquer alteração no projeto, recompilar o desktop a partir da raiz:
  `npx tauri build --no-bundle`.
- Usar a pasta padrão: `src-tauri/target/release/earthtranslate.exe`.
  Não definir `CARGO_TARGET_DIR` para pastas alternativas nem gerar cópias
  de executáveis de teste em diretórios temporários.
- Executar os testes aplicáveis antes de concluir a tarefa:
  - Interface: `npm test`.
  - Rust: `cargo test` em `src-tauri`.
  - Piper/Python: `py -3 -m unittest discover -s scripts -p 'test_piper_voices.py' -v`.
- Se testes ou compilação falharem, corrigir ou informar o bloqueio.
  Não apresentar a alteração como concluída com sucesso.

## Interface, temas e acessibilidade

- Para alterações de interface, verificar o comportamento nos modos padrão e
  compacto. Informar quando alguma verificação visual não tiver sido realizada.
- Novos componentes devem respeitar o tema selecionado, contraste, navegação
  por teclado e identificação acessível dos controles.
- Animações devem respeitar a preferência de movimento reduzido do sistema.

## Segurança

- Nunca registrar chaves de API, texto original ou traduções em logs.
- Não inserir credenciais no código, nos testes, na documentação ou no Git.

## Dependências

- Antes de adicionar uma biblioteca, justificar sua necessidade, impacto no
  tamanho/desempenho e licença.
- Preferir dependências existentes e recursos nativos quando atenderem à tarefa.

## Qualidade e documentação

- Adicionar ou atualizar testes automatizados para funcionalidades novas e
  correções, cobrindo os comportamentos afetados e casos de falha pertinentes.
- Atualizar o README e/ou a documentação correspondente quando mudar o
  comportamento, as configurações ou os requisitos do aplicativo.

## Escopo das alterações

- Manter as mudanças focadas no pedido do usuário.
- Evitar refatorações e alterações em arquivos que não sejam necessárias para
  a tarefa.

## Commit e push obrigatórios após alteração bem-sucedida

- Ao concluir e validar uma alteração de código, testes, documentação ou
  configuração, criar automaticamente um commit e enviá-lo ao remoto, sem
  aguardar novo pedido.
- Usar sempre Conventional Commits: `tipo(escopo): resumo`, com escopo opcional.
  Exemplos: `feat(ui): add loading indicator`,
  `fix(translation): prevent equal languages` e `docs: update project rules`.
- Escolher o tipo adequado, como `feat`, `fix`, `docs`, `test`, `refactor`,
  `perf`, `build`, `ci`, `style` ou `chore`. Identificar alterações incompatíveis
  com `!` e/ou rodapé `BREAKING CHANGE:`.
- Revisar `git status` e o diff antes do commit. Incluir somente arquivos ou
  trechos da tarefa atual; não incorporar alterações preexistentes ou trabalho
  não relacionado sem autorização. Não usar `git add .` indiscriminadamente.
- Não incluir executáveis de build, credenciais, modelos de voz ou dados locais.
- Não criar um commit de tarefa concluída enquanto a validação estiver falhando.
- Enviar o commit ao remoto configurado (`git push`) logo após criá-lo.
  Se o push falhar, informar o bloqueio e não apresentar a tarefa como enviada.
- Informar o hash do commit e o resultado do push ao finalizar.

## Publicação e instalação

- O push automático envia apenas commits; criar releases, tags de release e
  pacotes de distribuição continua exigindo solicitação explícita.
- Não substituir a instalação atual nem remover outras cópias do aplicativo
  sem autorização e escopo definido.
