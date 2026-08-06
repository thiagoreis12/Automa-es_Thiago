# Automação Aleevia — Robôs de Recebimento

Família de 5 robôs (Node.js + TypeScript + Playwright) que fazem login nos portais
das operadoras, baixam os **XML TISS** dos demonstrativos por período e geram uma
planilha **Excel**. Todos seguem o mesmo padrão: **credenciais em arquivo local**
(`companies.local.json`), **sem Admin API e sem banco de dados**.

| Bot | Pasta | Login | Período |
|-----|-------|-------|---------|
| Bradesco | `Recebimento-Bradesco` | credencial (automático) | intervalo por **dia** (mês-fechado) |
| Cassi | `Recebimento-Cassi` | credencial (automático) | intervalo de datas livre |
| Sulamérica | `Recebimento-Sulamerica` | credencial (automático) | intervalo de datas livre |
| Mediservice | `Recebimento-Mediservice` | **sessão** (`--login` 1x — tem reCAPTCHA) | mensal `MM/YYYY` |
| PortoSeguro | `Recebimento-PortoSeguro` | credencial (automático) | mensal `MM/YYYY` |

---

## Requisitos

- **Node.js 20+**
- Windows, macOS ou Linux (o código é multiplataforma)

---

## Preparação (1ª vez, em CADA pasta de bot)

```bash
cd "Recebimento-<Operadora>"
npm install                        # instala dependências
npx playwright install chromium    # baixa o navegador (NÃO vem no node_modules)

cp companies.local.example.json companies.local.json   # e PREENCHER as credenciais
cp .env.example .env                                    # e ajustar o período
```

### `companies.local.json` (credenciais — arquivo local, nunca versionado)

É um **array**, um objeto por empresa. Os campos variam por operadora — veja o
`companies.local.example.json` de cada pasta. Exemplo geral:

```json
[
  {
    "id": "core",
    "name": "Nome da Clínica",
    "login": "USUARIO_OU_CPF",
    "password": "SENHA",
    "cnpj": "SOMENTE_DIGITOS"
  }
]
```

- `id`: usado no `--company=<id>` (se omitido, é derivado do `name`).
- PortoSeguro também aceita `providerCode` (quando a conta tem mais de um prestador).

---

## Como rodar cada bot

Rode de dentro da pasta do bot. O `--` separa os argumentos do `npm`.

| Bot | Comando | Todas as empresas |
|-----|---------|-------------------|
| **Bradesco** | `npm run dev -- --company=<id>` | `npm run dev -- --company=all` |
| **Cassi** | `npm run dev -- --company=<id>` | `npm run dev -- --company=all` |
| **Sulamérica** | `npm run dev -- --company=<id>` | `npm run dev -- --all` |
| **Mediservice** | `npm run dev -- --company=<id>` | `npm run dev -- --all` |
| **PortoSeguro** | `npm run dev -- --company=<id>` | `npm run dev -- --company=all` |

> Rodar **sem** `--company` abre um **menu interativo** de seleção de empresa.

### Mediservice — login em 2 passos (tem reCAPTCHA)

O portal da Mediservice usa reCAPTCHA, então **não há login automático**:

```bash
# 1) UMA vez: abre janela visível, você faz o login manual (usuário, senha, reCAPTCHA)
npm run dev -- --login --company=<id>     # salva a sessão em .session.<id>.json

# 2) Depois, execuções normais reutilizam a sessão (headless, sem captcha)
npm run dev -- --company=<id>
```

Quando a sessão expirar, o bot avisa — basta repetir o passo 1.

### Produção (opcional)

```bash
npm run build && npm start
```

---

## Período de busca (no `.env` de cada bot)

**Todos os bots varrem MÊS A MÊS** — se você pedir Janeiro a Junho, cada mês é
buscado individualmente e os resultados são agregados (os portais costumam limitar
buscas longas; mês a mês evita voltar vazio).

| Bot | Variáveis | Exemplo |
|-----|-----------|---------|
| Bradesco | `DATE_MODE=custom` + `DATE_INITIAL` + `DATE_FINAL` (DD/MM/YYYY) | `01/01/2026` → `30/06/2026` |
| Cassi | `DATE_MODE=custom` + `DATE_INITIAL` + `DATE_FINAL` | idem |
| Sulamérica | `DATE_MODE=custom` + `DATE_INITIAL` + `DATE_FINAL` | idem |
| Mediservice | intervalo `PERIODO_INICIAL` + `PERIODO_FINAL` (MM/YYYY); ou `PERIODO=MM/YYYY`/`AUTO` (1 mês) | `01/2026` → `06/2026` |
| PortoSeguro | intervalo `PERIODO_INICIAL` + `PERIODO_FINAL` (MM/YYYY); ou `PERIODO=MM/YYYY`/`AUTO` (1 mês) | `01/2026` → `06/2026` |

- **Bradesco/Cassi/Sulamérica**: usam intervalo de datas por **dia** (`DATE_INITIAL`/`DATE_FINAL`, DD/MM/YYYY). `DATE_MODE=today` usa o mês atual e ignora as datas.
- **Mediservice/PortoSeguro**: usam **competência mensal**. Para um intervalo, defina `PERIODO_INICIAL` **e** `PERIODO_FINAL` (MM/YYYY) — têm prioridade sobre `PERIODO`. Sem eles, cai no `PERIODO` de um mês só (ou `AUTO` = mês atual).

---

## Saídas

Cada bot grava em sua própria pasta `downloads/`:

- os **XML TISS** baixados;
- a **planilha `.xlsx`** consolidada.

Logs em `logs/app.log` (geral) e `logs/errors.log` (erros).

---

## Levar para outra máquina (zip)

O código é portável (usa caminhos relativos), mas **NÃO copie `node_modules` nem o
navegador do Playwright** — eles têm binários específicos do SO e o Chromium fica
fora do `node_modules`.

**Recomendado:** no zip, deixe de fora `node_modules/`, `downloads/` e `logs/`.
Na máquina nova, em cada pasta de bot rode `npm install` + `npx playwright install chromium`.

| Item | Vai no zip? |
|------|-------------|
| Código (`src/`, `package.json`, configs) | ✅ Sim |
| `companies.local.json` / `.env` | ✅ Viaja (são **segredos** — cuidado) |
| `node_modules` | ❌ Não — `npm install` no destino |
| Chromium do Playwright | ❌ Não — `npx playwright install chromium` no destino |
| `.session.*.json` (Mediservice) | ❌ Provável expirar — refaça `--login` no destino |

---

## ⚠️ Segurança

- `companies.local.json`, `.env` e `.session.*.json` contêm **credenciais** e são
  **gitignored** (não entram no git), mas **entram num zip** — trate o arquivo com cuidado.
- Nunca versione esses arquivos nem os compartilhe em canais não confiáveis.
