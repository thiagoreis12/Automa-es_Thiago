# Bradesco Bot

Bot de automacao para o portal **Bradesco Saude - Referenciados**. Faz login,
lista os protocolos (Analise de Conta Medica) do periodo configurado e **baixa o
XML TISS de cada protocolo** (`obterCMXML.do`), extraindo os arquivos `.xml` para
uma pasta local.

## Indice

- [Requisitos](#requisitos)
- [Instalacao](#instalacao)
- [Configuracao](#configuracao)
- [Uso](#uso)
- [Arquitetura](#arquitetura)
- [Fluxo](#fluxo)
- [Saida](#saida)
- [Testes](#testes)

## Requisitos

- Node.js >= 18.0.0
- npm >= 9.0.0
- Conta Capsolver (resolucao de reCAPTCHA)

## Instalacao

```bash
npm install
npx playwright install chromium   # baixa o navegador do Playwright

cp .env.example .env               # configure as variaveis
cp companies.local.example.json companies.local.json   # preencha as credenciais
```

> **Ambiente Windows:** se o `node_modules` tiver vindo de outro SO (ex.: Mac),
> rode `npm install` novamente na maquina para baixar os binarios nativos
> corretos (esbuild/tsx e Playwright).

## Configuracao

### Variaveis de ambiente (`.env`)

| Variavel | Descricao | Padrao |
|----------|-----------|--------|
| `NODE_ENV` | `development` (browser visivel/aberto) ou `production` (headless, roda todas e fecha) | `development` |
| `HEADLESS` | Executar navegador sem interface (`true`/`false`) | `true` |
| `SLOW_MO` | Delay entre acoes (ms) | `0` |
| `TIMEOUT` | Timeout padrao (ms) | `30000` |
| `CAPSOLVER_API` | API key do Capsolver (reCAPTCHA) | — |
| `LOGIN_MAX_ATTEMPTS` | Tentativas maximas de login. **Use `1` em testes** para nao arriscar bloqueio da conta | `5` |
| `DATE_MODE` | `today` ou `custom` | `today` |
| `DATE_INITIAL` / `DATE_FINAL` | Periodo de busca (`DD/MM/YYYY`), modo `custom` | — |
| `LOG_LEVEL` | `error`, `warn`, `info`, `debug` | `info` |

### Credenciais das empresas (`companies.local.json`)

As credenciais de acesso ao portal ficam num arquivo **local**, `companies.local.json`
(na raiz do projeto, **fora do git** — ver `.gitignore`). Copie o template
`companies.local.example.json` e preencha:

```json
[
  {
    "id": "inepinstituto",
    "name": "INEP Instituto",
    "cpf": "somente_digitos",
    "cnpj": "somente_digitos",
    "password": "senha_do_portal",
    "cdReferencia": []
  }
]
```

- `id`: identificador usado no argumento `--company`.
- `cpf` / `cnpj` / `password`: credenciais do login referenciado (Pessoa Juridica).
- `cdReferencia`: pode ficar `[]` — o bot captura automaticamente do portal.

> **Nunca** coloque senha real no `companies.local.example.json` (esse e versionado).

### Bloqueio de conta

O portal **bloqueia o usuario** apos varias tentativas de login com dados
invalidos. Por isso:

- Em erro **permanente** (dados invalidos / conta bloqueada / tentativas
  excedidas) o bot **para na hora**, sem repetir.
- Em testes, rode com `LOGIN_MAX_ATTEMPTS=1`.
- Se a conta ja estiver bloqueada, desbloqueie no portal (fluxo
  "Esqueci minha senha" costuma limpar o bloqueio). Trocar a senha apenas no
  arquivo local **nao** desbloqueia.

## Uso

```bash
# Menu interativo (dev)
npm run dev

# Empresa especifica
npm run dev -- --company=inepinstituto

# Todas as empresas do companies.local.json
npm run dev -- --company=all

# Producao (compilado)
npm run build
npm start
```

### Descobrir/mapear endpoints do portal

```bash
npm run capture
```

Abre o Chrome; voce navega/baixa manualmente e o script registra as chamadas
(incluindo downloads) em `logs/api-capture.json`.

## Arquitetura

Page Object Model + servicos, com principios SOLID.

```
src/
├── browser/              # BrowserManager (Playwright, singleton)
├── config/
│   ├── index.ts          # env, browser, urls, diretorios
│   ├── companies.ts      # loader de credenciais do companies.local.json
│   └── dates.ts          # datas de busca
├── pages/                # Page Objects (Login, Faturamento, Base)
├── services/
│   ├── LoginService.ts       # login + retry + guard anti-bloqueio
│   ├── CaptchaSolver.ts      # reCAPTCHA (Capsolver)
│   ├── ApiClient.ts          # HTTP com cookies da sessao (+ downloadBuffer)
│   ├── ProtocoloApiService.ts# lista protocolos via API do portal
│   └── XmlDownloadService.ts # baixa (obterCMXML.do) e extrai o XML TISS
├── utils/
│   ├── numeroControle.ts # captura o nroControle (GUID de sessao) dos requests
│   ├── cli.ts / menu.ts / logger.ts / retry.ts
└── index.ts              # orquestra o fluxo (BradescoBot)
```

| Tecnologia | Uso |
|------------|-----|
| TypeScript | Linguagem |
| Playwright | Automacao de browser |
| adm-zip | Extracao do zip de XML |
| Winston | Logs |
| Vitest | Testes |

## Fluxo

Para cada empresa (credencial do `companies.local.json`):

1. **Login** no portal (reCAPTCHA resolvido via Capsolver).
2. **Captura o `nroControle`** (GUID de sessao) observando as requisicoes.
3. Navega para **Faturamento > Analise de Conta Medica** e captura os cookies.
4. **Lista os protocolos** do periodo via API (`iniciarListarProtocolos.do`).
5. Para cada protocolo, monta a URL do **`obterCMXML.do`** (com o `nroControle`),
   **baixa o `.zip`** retornado e **extrai o(s) `.xml`**.

O download e um `GET` autenticado por cookie — nao precisa abrir o protocolo na
tela.

## Saida

| Diretorio | Conteudo |
|-----------|----------|
| `downloads/XML/{empresa}/` | Arquivos `.xml` extraidos (nome = numero do protocolo) |
| `logs/` | Logs (Winston) |
| `screenshots/` | Screenshots de debug (erros, apos login) |

## Testes

```bash
npm test          # watch
npm run test:run  # uma vez
npm run test:coverage
```

## Licenca

ISC
