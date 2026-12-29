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
py -3 scripts/piper_voices.py install pt en ja he
py -3 scripts/piper_voices.py list
py -3 scripts/piper_voices.py speak pt "Olá, como vai?"
py -3 scripts/piper_voices.py remove ja
```

É possível instalar apenas os idiomas desejados, por exemplo `install en`.
A remoção apaga somente os arquivos da voz selecionada; o motor e dependências
compartilhados permanecem para as outras vozes. O japonês instala também
dependências e dicionários adicionais. A voz hebraica SASpeech (`he`, 63 MB)
usa o fonetizador hebraico já incluído no Piper 1.9.0. Os modelos são baixados
de uma revisão fixa e verificados por SHA-256. O áudio gerado é reproduzido
localmente; o texto não é enviado a serviços externos.

Para reduzir o tempo de espera, o motor é mantido aberto enquanto o aplicativo
está em execução e conserva até duas vozes carregadas em memória. A primeira
reprodução de cada voz pode demorar mais; ao instalar ou remover uma voz, o
motor é reiniciado para liberar os arquivos. Pedir uma voz que não está
instalada não descarrega as outras vozes.

O aplicativo mostra uma leitura aproximada abaixo do **texto original** e da
**tradução**, nos modos padrão e compacto, para cada texto com até três palavras.
Em **Configurações → Seu idioma para a pronúncia escrita**,
escolha o idioma de quem está lendo: português, inglês, espanhol, francês,
alemão, italiano ou japonês (katakana). O padrão lê o idioma/região do Windows;
quando não houver perfil correspondente, usa inglês, indicado na configuração.
A preferência é salva e não altera os idiomas de entrada ou saída da tradução.
Ao trocar o idioma de leitura, a pronúncia exibida é adaptada sem pedir ao
Piper que processe novamente o mesmo texto.

O IPA do eSpeak/Piper é usado apenas internamente e convertido por regras
fonéticas em grafias familiares. Sílabas tônicas aparecem em maiúsculas. É
uma aproximação: sons sem equivalente no idioma do usuário não são preservados
exatamente; use o áudio para conferir. Símbolos não reconhecidos resultam em
leitura indisponível, em vez de exibir IPA ou uma conversão parcial.
Para japonês, o OpenJTalk fornece a leitura kana; o WanaKana (MIT) auxilia
na adaptação para os demais idiomas. Para hebraico, o Piper inclui um
fonetizador que pode estimar as vogais mesmo quando o texto não tem sinais vocálicos.

É necessário instalar pelo menos uma voz offline para criar o ambiente Piper
e, para japonês, a voz japonesa para instalar o OpenJTalk. Com o idioma de
entrada explícito, a leitura funciona offline após uma pausa na digitação,
sem precisar traduzir. Em **Detectar idioma**, é preciso traduzir primeiro
para obter o idioma de origem do provedor. Editar o texto invalida a detecção
anterior. A leitura da tradução usa o idioma em que ela foi gerada e não faz
chamadas adicionais ao provedor.

O Piper 1.9.0 é GPL-3.0-or-later. Cada voz tem termos próprios: a voz japonesa
Hi-Fi Captain usa uma base de dados CC BY-NC-SA 4.0, e a voz hebraica SASpeech usa
uma base de dados com [licença própria de uso não comercial](https://www.openslr.org/134/)
e restrições adicionais, incluindo uso político e radiodifusão. Consulte os cartões de
[português](https://huggingface.co/rhasspy/piper-voices/blob/7e394cbe8861b97c4b4bccbae60f2ce57dcd916f/pt/pt_BR/cadu/medium/MODEL_CARD),
[inglês](https://huggingface.co/rhasspy/piper-voices/blob/7e394cbe8861b97c4b4bccbae60f2ce57dcd916f/en/en_US/lessac/medium/MODEL_CARD),
[japonês](https://huggingface.co/rhasspy/piper-voices/blob/7e394cbe8861b97c4b4bccbae60f2ce57dcd916f/ja/ja_JP/hi_fi_captain/medium/MODEL_CARD)
e [hebraico](https://huggingface.co/rhasspy/piper-voices/blob/7e394cbe8861b97c4b4bccbae60f2ce57dcd916f/he/he_IL/saspeech/medium/MODEL_CARD).
