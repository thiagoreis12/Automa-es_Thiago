# Cassi Bot

Bot de automacao que faz login no portal **Cassi Prestador**, baixa o **XML TISS**
dos Demonstrativos de Analise de Contas por protocolo e gera uma planilha Excel.
As credenciais ficam em um arquivo local (sem Admin API / sem banco de dados).

## Requisitos

- Node.js 22+
- Playwright (Chromium)

## Instalacao

```bash
npm install
npx playwright install chromium
```

## Configuracao

### 1. Ambiente (`.env`)

```bash
cp .env.example .env
```

```env
NODE_ENV=development

HEADLESS=true
SLOW_MO=0
TIMEOUT=30000

# Periodo de busca (today = hoje; custom = intervalo abaixo)
DATE_MODE=custom
DATE_INITIAL=01/01/2026
DATE_FINAL=30/06/2026

LOG_LEVEL=info
```

| Variavel | Descricao | Valores | Padrao |
|----------|-----------|---------|--------|
| `NODE_ENV` | Ambiente | `development`, `production` | `development` |
| `HEADLESS` | Navegador sem interface | `true`, `false` | `true` |
| `SLOW_MO` | Delay entre acoes (ms) | numero | `0` |
| `TIMEOUT` | Timeout padrao (ms) | numero | `30000` |
| `DATE_MODE` | Modo de datas | `today`, `custom` | `today` |
| `DATE_INITIAL` / `DATE_FINAL` | Intervalo (DD/MM/YYYY), so no modo `custom` | data | — |
| `LOG_LEVEL` | Nivel de log | `error`, `warn`, `info`, `debug` | `info` |

O portal Cassi filtra por **intervalo de datas livre** (nao ha trava por mes),
entao `DATE_INITIAL`/`DATE_FINAL` podem abranger varios meses.

### 2. Credenciais (`companies.local.json`)

As credenciais do portal Cassi ficam em `companies.local.json` (gitignored, nunca
versionado). Crie a partir do exemplo e preencha:

```bash
cp companies.local.example.json companies.local.json
```

```json
[
  {
    "id": "core",
    "name": "Core",
    "cnpj": "SOMENTE_DIGITOS",
    "password": "SENHA_DO_PORTAL"
  }
]
```

- E um **array** — adicione um objeto por empresa.
- `cnpj`: somente digitos. `password`: senha do portal Cassi.
- `id`: opcional (derivado do nome se ausente); e o valor usado em `--company=`.

## Uso

```bash
# Menu interativo (desenvolvimento)
npm run dev

# Empresa especifica
npm run dev -- --company=core

# Todas as empresas
npm run dev -- --company=all
```

Producao:

```bash
npm run build
npm start
```

## Fluxo

1. Carrega credenciais de `companies.local.json`.
2. Para cada empresa:
   - Login no portal Cassi (CNPJ + senha).
   - Acessa "Demonstrativos de Pagamentos TISS" > "Demonstrativos de Analise de Contas".
   - Busca protocolos do periodo (`POST /Consultar`).
   - Baixa o **XML TISS** de cada protocolo (`POST /ExportarPara`, botao XML).
   - Parseia os XMLs e gera **Excel**.

## Saidas

```
downloads/Analise/{Empresa}_{Protocolo}_{Data}.xml   # XML TISS por protocolo
downloads/Arquivo/{Empresa}_Analise_{Timestamp}.xlsx # planilha consolidada
```

## Estrutura

```
src/
├── browser/BrowserManager.ts    # Playwright (singleton)
├── config/
│   ├── index.ts                 # Configuracoes
│   ├── companies.ts             # Loader de credenciais (arquivo local)
│   └── dates.ts                 # Periodo de busca
├── pages/                       # Page Objects (login, dashboard)
├── services/
│   ├── ApiClient.ts             # HTTP com cookies (portal Cassi)
│   ├── LoginService.ts          # Autenticacao
│   ├── DemonstrativoService.ts  # Busca + download de XML
│   ├── XmlParser.ts             # XML TISS -> linhas
│   └── ExcelExporter.ts         # Exportacao Excel
├── utils/                       # logger, retry, cli, menu
└── index.ts                     # Entry point (CassiBot)
```

## Testes

```bash
npm run test:run
```

## Logs

- `logs/app.log` — log geral
- `logs/errors.log` — apenas erros
