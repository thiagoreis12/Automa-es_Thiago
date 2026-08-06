# Recebimento-Assim

Bot de recebimento do **Demonstrativo de Análise de Conta** do portal ASSIM Saúde
(Portal TISS / InterSystems Caché CSP), 100% via HTTP (sem browser).

Fluxo: login → abre Demonstrativos → por competência (mês) lista os protocolos via
HyperEvent do Caché → por protocolo baixa o ZIP → extrai o XML TISS
`DEMONSTRATIVO_ANALISE_CONTA` → gera XLSX. Detalhes da engenharia reversa do portal em
[`docs/PORTAL-ASSIM.md`](docs/PORTAL-ASSIM.md).

## Setup

```bash
npm install
cp companies.local.example.json companies.local.json   # preencha credenciado + senha
cp .env.example .env                                     # ajuste PERIODO_INICIAL/FINAL
```

`companies.local.json` (gitignored) — o login é o número do **credenciado** (ex.: `20346`),
não o CNPJ:

```json
[
  { "id": "prontobaby", "name": "PRONTOBABY HOSPITAL DA CRIANCA LTDA",
    "credenciado": "20346", "password": "...", "cnpj": "", "dental": false }
]
```

## Rodar

```bash
npm run dev                                        # MENU: escolhe prestador + pergunta a competencia
npm run dev -- --company=pb --periodo=202606       # uma empresa, um mes
npm run dev -- --all --inicio=202601 --fim=202606  # todas, intervalo mes a mes
```

**Prestador:** sem `--company`/`--all` num terminal, abre um menu de seleção.

**Competência (mês)** — prioridade: **CLI** > **.env** > **menu** > mês atual.
- CLI: `--periodo=YYYYMM` (um mês) ou `--inicio=YYYYMM --fim=YYYYMM` (intervalo). Aceita `MM/YYYY`.
- `.env`: `PERIODO_INICIAL`/`PERIODO_FINAL` ou `PERIODO`.
- Sem nada, no menu interativo, ele **pergunta** (Enter = mês atual).

Saída: `downloads/{nome-da-empresa}/` com os XMLs (`analise_conta_{credenciado}_{protocolo}.xml`)
e o Excel (`analise_conta_{nome}.xlsx`). Nomes **determinísticos** — re-rodar sobrescreve, sem
duplicata (regra do projeto).

## Verificar/testar

```bash
node node_modules/typescript/bin/tsc --noEmit          # typecheck
node node_modules/vitest/vitest.mjs run                # testes unitarios (parsing)
node node_modules/tsx/dist/cli.mjs src/scripts/validarSample.ts   # parser vs XML real (se houver sample)
```

## Notas

- **Demonstrativo de Pagamento**: a API existe mas está *server-gated* para o credenciado
  testado (20346) — download bloqueado (`Periodo Invalido`). Revisitar com um prestador que
  tenha a tela habilitada. Ver `docs/PORTAL-ASSIM.md`.
- **Aba/sessão única**: o portal só permite uma aba do sistema aberta; rode o bot com o portal
  fechado no navegador.
