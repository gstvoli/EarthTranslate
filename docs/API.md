# Integração de tradução

O EarthTranslate usa o provedor configurado na tela de configurações.
Os endpoints são selecionados automaticamente no backend pelo provedor; a
interface não solicita nem envia um endpoint personalizado. Valores antigos
salvos nas preferências são ignorados. O campo de chave de API aparece apenas
para LibreTranslate e Google Cloud Translation, não para MyMemory.
O aplicativo reutiliza conexões HTTP entre traduções. Cada chamada tem um
limite de 5 segundos para estabelecer a conexão e de 15 segundos no total.
Se o provedor não devolver uma tradução principal, o painel de resultado
mostra uma mensagem de erro.

## Armazenamento das chaves

No macOS, as chaves ficam no app Chaves (Keychain). No Linux, ficam no cofre
compatível com Secret Service, como o GNOME Keyring. O cofre precisa estar
disponível e desbloqueado para provedores com chave; o MyMemory funciona sem
cofre.

No Windows, as chaves ficam em
`%LOCALAPPDATA%\com.earthtranslate.desktop\credentials.sqlite3`. A tabela
`translation_api_keys` guarda um valor criptografado por provedor. A DPAPI
do Windows protege os valores para a conta que os salvou. Copiar o banco
para outra conta ou computador não substitui o cadastro das chaves.

Ao consultar um provedor sem chave no banco, o app importa uma chave antiga
do Gerenciador de Credenciais do Windows se houver. Chaves que só existiam
na memória da versão anterior precisam ser cadastradas novamente.
O campo fica em branco ao reabrir as Configurações; a mensagem abaixo dele
indica se há uma chave salva. Salvar com o campo vazio mantém a chave.

## MyMemory — padrão gratuito

O MyMemory é o provedor padrão. Ele não exige chave de API:

```http
GET https://api.mymemory.translated.net/get?q=Hello%2C%20world!&langpair=autodetect%7Cpt
```

Para traduzir do português selecionado manualmente para o hebraico, o app usa
`pt-BR|he` ao consultar o MyMemory.

Uma resposta bem-sucedida segue o formato:

```json
{
  "responseData": {
    "translatedText": "Olá, mundo!",
    "detectedLanguage": "en"
  },
  "responseStatus": 200,
  "matches": [
    { "translation": "Olá mundo" },
    { "translation": "Oi, mundo!" }
  ]
}
```

Limites gratuitos atuais:

- 5.000 caracteres por dia por IP;
- 500 bytes por chamada;
- 50.000 caracteres por dia quando o usuário fornece um email válido ao MyMemory.

Quando há tradução principal, o EarthTranslate exibe até três itens distintos
de `matches` como **Outras traduções e expressões** e até cinco resultados
adicionais no bloco lateral **Mais**. Essas opções são correspondências
retornadas pelo MyMemory, não definições de dicionário.

## LibreTranslate — alternativa com chave

```http
POST https://libretranslate.com/translate
Content-Type: application/json
```

```json
{
  "q": "Hello, world!",
  "source": "auto",
  "target": "pt",
  "format": "text",
  "api_key": "CHAVE_CADASTRADA"
}
```

`api_key` só é incluído quando uma chave foi cadastrada. O backend não devolve a chave salva à interface, e ela não é gravada no `localStorage`.

O endpoint público do LibreTranslate atualmente exige chave de API. Sem ela, ele retorna `400 Bad Request` com a mensagem para criar uma chave no portal do LibreTranslate.

## Google Cloud Translation — API com cobrança por uso

Ative a **Cloud Translation API** no projeto do Google Cloud e cadastre uma chave
de API nas configurações do EarthTranslate. Ela é salva separadamente da chave
do LibreTranslate.

```http
POST https://translation.googleapis.com/language/translate/v2?key=CHAVE_CADASTRADA
Content-Type: application/json
```

```json
{
  "q": "Hello, world!",
  "target": "pt",
  "format": "text"
}
```

Quando o idioma de entrada é selecionado manualmente, o EarthTranslate também
envia `source`. Para detecção automática, esse campo é omitido conforme a API
do Google requer. Restrinja a chave no Google Cloud à Cloud Translation API e
acompanhe a cobrança e as cotas do projeto.

### HTTP 403 — acesso negado

No Google Cloud Console, selecione o **projeto que criou a chave** e confira:

1. A [Cloud Translation API](https://console.cloud.google.com/apis/library/translate.googleapis.com) está ativada.
2. O [faturamento](https://console.cloud.google.com/billing) está ativo e vinculado ao mesmo projeto.
3. Em [APIs e serviços → Credenciais](https://console.cloud.google.com/apis/credentials),
   as **Restrições de API** da chave permitem a Cloud Translation API. O
   EarthTranslate faz chamadas diretas do aplicativo desktop; uma chave restrita a sites
   (referenciadores HTTP), Android ou iOS não serve. Se usar restrição por IP,
   autorize o IP público de saída da rede.

O código `ACCESS_DENIED` do Google não identifica qual desses pontos falhou.
Quando o Google informa um motivo específico, o app mostra a orientação
correspondente sem exibir o JSON bruto. Um `403` com motivo de cota indica
limite de uso em vez de falta de permissão.

Textos enviados para qualquer provedor deixam o computador. Não use o serviço gratuito para conteúdo confidencial.
