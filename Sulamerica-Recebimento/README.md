# Recebimento SulAmérica

Bot que faz login no portal **SulAmérica Saúde (Prestador)**, baixa os XML TISS
dos demonstrativos de **Pagamento (DP)** e **Crédito/Análise (DC)** por data de
pagamento e gera uma planilha Excel. Credenciais em arquivo local (sem Admin API,
sem banco de dados).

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

# Periodo (today = hoje; custom = intervalo abaixo, DD/MM/YYYY)
DATE_MODE=custom
DATE_INITIAL=01/03/2026
DATE_FINAL=31/03/2026

LOG_LEVEL=info
```

O portal filtra por **intervalo de datas livre** (sem trava por mês).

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
    "code": "CODIGO_PRESTADOR_OPCIONAL",
    "user": "USUARIO_DO_PORTAL",
    "password": "SENHA_DO_PORTAL",
    "cnpj": "SOMENTE_DIGITOS"
  }
]
```

- É um **array** — um objeto por empresa.
- `user` + `password`: acesso ao portal. `cnpj`: só dígitos.
- `code` (código do prestador) é opcional — o bot também o obtém do portal após o login.
- `id`: opcional (derivado do nome se ausente); usado em `--company=`.

## Uso

```bash
npm run dev                       # menu interativo
npm run dev -- --company=core     # empresa especifica
npm run dev -- --all              # todas
```

Produção:

```bash
npm run build && npm start
```

## Fluxo

1. Carrega credenciais de `companies.local.json`.
2. Login no portal + obtém o código do prestador.
3. Via APIs internas (JSP) do módulo Demonstrativos: consulta pagamentos do
   período e extrai as datas de pagamento.
4. Para cada data, baixa o **ZIP** (DP e DC) do Google Cloud, **extrai o XML** e
   salva; gera o **Excel** consolidado. Os ZIPs são removidos, mantendo os XML.

## Saídas

```
downloads/{YYYY-MM-DD}/{empresa}/Demonstrativo Pagamento/DP_{data}_{codigo}.xml
downloads/{YYYY-MM-DD}/{empresa}/Demonstrativo Contas/DC_{data}_{codigo}.xml
downloads/{YYYY-MM-DD}/{empresa}/demonstrativos_{empresa}_{data}.xlsx   # planilha consolidada (lê os dois tipos)
```

DP (Demonstrativo de Pagamento) e DC (Demonstrativo de Contas/Crédito) ficam em
subpastas separadas por tipo, dentro da subpasta de cada empresa — evita
misturar os dois tipos de arquivo. O Excel consolidado continua único por
empresa, mesclando dados dos dois tipos.

## Testes

```bash
npm test
```

## Logs

- `logs/app.log` — log geral
- `logs/errors.log` — apenas erros
