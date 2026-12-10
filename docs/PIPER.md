# Protótipo do gerenciador Piper

O gerenciador Piper é acessível em **Configurações → Vozes offline**.
O instalador do EarthTranslate ainda não instala as vozes automaticamente;
no primeiro acesso, é oferecida a opção de escolher os idiomas na tela de
configurações depois de instalar o aplicativo.
Também está disponível o script `scripts/piper_voices.py`. Requer Windows
x64, Python 3.10 ou superior com `venv` e `pip`, acesso à internet para
instalação e espaço em disco para o ambiente Python, dependências e vozes.
Não precisa de Python instalado globalmente com pacotes do Piper: o script
cria um ambiente virtual privado dentro de `%LOCALAPPDATA%\EarthTranslate\piper`.

Na raiz do projeto:

```powershell
py -3 scripts/piper_voices.py install pt en ja
py -3 scripts/piper_voices.py list
py -3 scripts/piper_voices.py speak pt "Olá, como vai?"
py -3 scripts/piper_voices.py remove ja
```

É possível instalar apenas os idiomas desejados, por exemplo `install en`.
A remoção apaga somente os arquivos da voz selecionada; o motor e dependências
compartilhados permanecem para as outras vozes. O japonês instala também
dependências e dicionários adicionais. Os modelos são baixados de uma revisão
fixa e verificados por SHA-256. O áudio gerado é reproduzido localmente; o
texto não é enviado a serviços externos.

Para reduzir o tempo de espera, o motor é mantido aberto enquanto o aplicativo
está em execução e conserva até duas vozes carregadas em memória. A primeira
reprodução de cada voz pode demorar mais; ao instalar ou remover uma voz, o
motor é reiniciado para liberar os arquivos.

Para traduções de até três palavras, o aplicativo também pode mostrar a
pronúncia escrita offline: IPA para português, inglês, espanhol, francês,
alemão e italiano, e romaji para japonês. O IPA usa o eSpeak incluído no
ambiente Piper. Para japonês, o OpenJTalk fornece a leitura e o WanaKana
(MIT) converte kana para romaji. É necessário instalar pelo menos uma voz
offline para criar o ambiente Piper e, para romaji, a voz japonesa para
instalar o OpenJTalk. O recurso não faz chamadas adicionais ao Google.

O Piper 1.9.0 é GPL-3.0-or-later. Cada voz tem termos próprios: a voz japonesa
Hi-Fi Captain usa uma base de dados CC BY-NC-SA 4.0; confira as respectivas
licenças antes de distribuir ou usar comercialmente. Consulte os cartões de
[português](https://huggingface.co/rhasspy/piper-voices/blob/7e394cbe8861b97c4b4bccbae60f2ce57dcd916f/pt/pt_BR/cadu/medium/MODEL_CARD),
[inglês](https://huggingface.co/rhasspy/piper-voices/blob/7e394cbe8861b97c4b4bccbae60f2ce57dcd916f/en/en_US/lessac/medium/MODEL_CARD)
e [japonês](https://huggingface.co/rhasspy/piper-voices/blob/7e394cbe8861b97c4b4bccbae60f2ce57dcd916f/ja/ja_JP/hi_fi_captain/medium/MODEL_CARD).
