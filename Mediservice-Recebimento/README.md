# Mediservice Bot

Bot que baixa os XML TISS dos demonstrativos de **Análise de Conta** (TISS 4.02)
e de **Pagamento** (TISS 4.03) do portal **Mediservice (Credenciado)** por período
e gera uma planilha Excel. Credenciais em arquivo local (sem Admin API, sem banco).

> **Login via sessão:** o portal pode ou não exibir reCAPTCHA dependendo da conta —
> confirmado ao vivo que a INEP **não tem captcha**, então o login automático
> (`src/scripts/autoLogin.ts`, preenche usuário/senha e clica "Acessar" sozinho,
> janela visível só pra gerar a sessão) funciona direto:
> `npx tsx src/scripts/autoLogin.ts <id-da-empresa>`. Se uma conta específica
> exigir reCAPTCHA, o autoLogin falha ("provável rejeição do reCAPTCHA
> invisível") e aí sim é preciso o modo manual `--login` abaixo. De qualquer
> forma a sessão fica salva em `.session.{id}.json` e as execuções normais
> **reutilizam essa sessão** (headless) até ela expirar.

## Requisitos

- Node.js 20+
- Playwright (Chromium)

## Instalação

```bash
npm install
npx playwright install chromium
```

## Configuração

### 1. Ambiente (`.env`)

```bash
cp .env.example .env
```

```env
NODE_ENV=development
HEADLESS=true
SLOW_MO=0
TIMEOUT=30000

# Periodo: AUTO = mes/ano atual, ou MM/YYYY para um mes especifico
PERIODO=AUTO

LOG_LEVEL=info
```

### 2. Credenciais (`companies.local.json`)

Arquivo local, **gitignored** (nunca versionado). Crie a partir do exemplo:

```bash
cp companies.local.example.json companies.local.json
```

```json
[
  {
    "id": "core",
    "name": "Core",
    "login": "USUARIO_DO_PORTAL",
    "password": "SENHA_DO_PORTAL",
    "cnpj": "SOMENTE_DIGITOS"
  }
]
```

- É um **array** — um objeto por empresa.
- `login` + `password`: usados no login (automático via `autoLogin.ts` ou manual via `--login`). `cnpj`: só dígitos.
- `id`: opcional (derivado do nome se ausente); usado em `--company=` e no nome da sessão (`.session.{id}.json`).

## Uso

### 1. Login (uma vez por empresa, até a sessão expirar)

**Automático (tenta primeiro)** — preenche usuário/senha e envia sozinho, sem
precisar de interação:

```bash
npx tsx src/scripts/autoLogin.ts core     # login de uma empresa
npx tsx src/scripts/autoLogin.ts          # login de todas as empresas configuradas
```

**Manual (só se a conta exigir reCAPTCHA)** — abre uma janela visível para você
fazer o login manual (usuário, senha, reCAPTCHA):

```bash
npm run dev -- --login --company=core   # login de uma empresa
npm run dev -- --login --all            # login de todas
```

Nos dois casos a sessão é salva em `.session.{id}.json`.

### 2. Execução normal (reusa a sessão, headless)

```bash
npm run dev -- --company=core     # empresa especifica
npm run dev -- --all              # todas
npm run dev                       # menu interativo
```

Se a sessão tiver expirado, o bot avisa e você refaz o passo 1.

Produção:

```bash
npm run build && npm start
```

## Fluxo

1. Carrega credenciais de `companies.local.json`.
2. Reutiliza a sessão salva (`.session.{id}.json`); se não houver/expirou, orienta rodar `--login`.
3. **Análise de Conta Médica** (TISS 4.02, iframe legado): preenche período,
   "Contas com Glosa", lista e baixa o XML.
4. **Pagamento** (TISS 4.03, form Angular nativo): preenche período (`mm/aaaa`),
   marca a versão 4.03, clica "Gerar Arquivo XML" → baixa um **ZIP** e extrai o XML.
5. Parseia os XML, casa a data de pagamento por protocolo/guia e gera o **Excel**
   consolidado. Os XML são mantidos junto do Excel.

## Saídas

```
downloads/Analise/*.xml     # XML de análise (TISS 4.02)
downloads/Pagamento/*.xml   # XML de pagamento (TISS 4.03, extraído do ZIP)
downloads/Analise/*.xlsx    # planilha consolidada
```

## Testes

```bash
npm test
```

## Logs

- `logs/app.log` — log geral
- `logs/errors.log` — apenas erros
