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

## Commit obrigatório após alteração bem-sucedida

- Ao concluir e validar uma alteração de código, testes, documentação ou
  configuração, criar automaticamente um commit local, sem aguardar novo pedido.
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
- Informar o hash do commit ao finalizar.

## Publicação e instalação

- Commit automático não autoriza push: enviar ao remoto somente quando solicitado.
- Criar releases, tags de release e pacotes de distribuição somente mediante
  solicitação explícita.
- Não substituir a instalação atual nem remover outras cópias do aplicativo
  sem autorização e escopo definido.
