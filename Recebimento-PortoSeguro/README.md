# Porto Seguro Bot

Bot que faz login no portal **Porto Seguro Saúde (Prestador)**, navega até o
módulo TISS (iframe `saudeportomed.com.br`), baixa os XML TISS dos demonstrativos
de análise de conta por convênio/período e gera uma planilha Excel. Credenciais
em arquivo local (sem Admin API, sem banco de dados).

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
HEADLESS=false
SLOW_MO=0
TIMEOUT=30000

# Periodo: AUTO = mes atual, ou MM/YYYY para um mes especifico
PERIODO=AUTO

LOG_LEVEL=info
```

O `.env.example` vem com `HEADLESS=false` para depurar com o navegador visível.
Em produção ou CI, use `HEADLESS=true`.

O portal filtra por **mês/ano** (`PERIODO=MM/YYYY`).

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
    "login": "CPF_OU_LOGIN_DO_PORTAL",
    "password": "SENHA_DO_PORTAL",
    "providerCode": "CODIGO_DO_PRESTADOR_OPCIONAL",
    "cnpj": "SOMENTE_DIGITOS",
    "cnes": "OPCIONAL"
  }
]
```

- É um **array** — um objeto por empresa.
- `login` + `password`: acesso ao portal. `providerCode`: usado quando a conta
  tem mais de um prestador (seleção de prestador após o login).
- `id`: opcional (derivado do nome se ausente); usado em `--company=`.

## Uso

```bash
npm run dev                       # menu interativo
npm run dev -- --company=core     # empresa especifica
npm run dev -- --company=all      # todas
```

Produção:

```bash
npm run build && npm start
```

## Fluxo

1. Carrega credenciais de `companies.local.json`.
2. Login no portal (+ seleção de prestador via `providerCode`, se aplicável).
3. Navega para Faturamento → iframe TISS → Análise de Conta.
4. Para cada convênio, lista protocolos do período e baixa os XML TISS.
5. Parseia os XML e gera o **Excel** consolidado. Os XML são mantidos junto do Excel.

## Saídas

```
downloads/*.xml     # XML TISS por protocolo
downloads/*.xlsx    # planilha consolidada
```

## Testes

```bash
npm test
```

## Logs

- `logs/app.log` — log geral
- `logs/errors.log` — apenas erros
