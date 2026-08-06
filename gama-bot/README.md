# Gama Bot

Bot de automacao para o **Portal Credenciado Gama Saude** (TopSaudeHub). Faz
login, navega pelo menu de demonstrativos e baixa, mes a mes, o
**Demonstrativo de Conta Medica** e o **Demonstrativo de Pagamento** de cada
clinica configurada, salvando os arquivos `.txt` em pastas organizadas por
clinica.

## Indice

- [Requisitos](#requisitos)
- [Instalacao](#instalacao)
- [Configuracao](#configuracao)
- [Uso](#uso)
- [Arquitetura](#arquitetura)
- [Fluxo](#fluxo)
- [Saida](#saida)
- [Testes](#testes)
- [Pontos de atencao](#pontos-de-atencao)

## Requisitos

- Node.js >= 18.0.0
- npm >= 9.0.0

## Instalacao

```bash
npm install
npx playwright install chromium   # baixa o navegador do Playwright

cp .env.example .env                                     # configure as variaveis
cp companies.local.example.json companies.local.json     # preencha usuario/senha das clinicas
```

## Configuracao

### Variaveis de ambiente (`.env`)

| Variavel | Descricao | Padrao |
|----------|-----------|--------|
| `NODE_ENV` | `development` (browser visivel, pede a clinica no menu) ou `production` (headless, roda todas e fecha) | `development` |
| `HEADLESS` | Executar navegador sem interface (`true`/`false`) | `true` |
| `SLOW_MO` | Delay entre acoes (ms) | `0` |
| `TIMEOUT` | Timeout padrao (ms) | `30000` |
| `LOGIN_MAX_ATTEMPTS` | Tentativas maximas de login. **Use `1` em testes** para nao arriscar bloqueio da conta | `3` |
| `BASE_URL` | URL base do portal | `https://gama.topsaudehub.com.br/PortalCredenciado` |
| `DATE_INITIAL` / `DATE_FINAL` | Periodo de busca dos demonstrativos (`MM/YYYY`, inclusive) | `01/2026` / `06/2026` |
| `LOG_LEVEL` | `error`, `warn`, `info`, `debug` | `info` |

### Credenciais das clinicas (`companies.local.json`)

Arquivo **local**, fora do git (ver `.gitignore`). Copie o template
`companies.local.example.json` e preencha:

```json
[
  {
    "id": "clinica-exemplo",
    "name": "Clinica Exemplo",
    "usuario": "usuario_do_portal",
    "senha": "senha_do_portal"
  }
]
```

- `id`: identificador usado no argumento `--company`.
- `name`: usado para nomear a pasta de download da clinica.
- `usuario` / `senha`: login referenciado do Portal Credenciado.

## Uso

```bash
# Menu interativo (dev) - pergunta qual clinica rodar
npm run dev

# Clinica especifica
npm run dev -- --company=clinica-exemplo

# Todas as clinicas do companies.local.json
npm run dev -- --company=all

# Producao (compilado)
npm run build
npm start
```

## Arquitetura

Page Object Model + servicos, no mesmo padrao usado no bot do Bradesco.

```
src/
├── browser/
│   └── BrowserManager.ts     # singleton do Playwright (browser/contexto)
├── config/
│   ├── index.ts              # env, browser, urls, diretorios, tipos de demonstrativo
│   ├── companies.ts          # loader de credenciais do companies.local.json
│   └── dates.ts              # gera a lista de meses/anos do periodo configurado
├── pages/
│   ├── BasePage.ts
│   ├── LoginPage.ts           # usuario, senha, botao ENTRAR
│   └── DemonstrativosPage.ts  # menu superior, selecao de mes/ano, botao "Gerar arquivo"
├── services/
│   ├── LoginService.ts        # login + retry + guard anti-bloqueio
│   └── DownloadService.ts     # percorre os meses e baixa os 2 tipos de demonstrativo
├── utils/
│   ├── cli.ts / menu.ts / logger.ts / retry.ts
└── index.ts                   # orquestra o fluxo (GamaBot)
```

| Tecnologia | Uso |
|------------|-----|
| TypeScript | Linguagem |
| Playwright | Automacao de browser (inclusive interceptar downloads) |
| Winston | Logs |
| Vitest | Testes |

## Fluxo

Para cada clinica (credencial do `companies.local.json`):

1. **Login** no portal (`#usuario`, `#senha`, `#login-submit`).
2. Para **cada tipo de demonstrativo** (Conta Medica e Pagamento):
   1. Clica no logo/menu superior (`#header_logo_topdown`).
   2. Clica no link do demonstrativo correspondente (via `data-href`).
   3. Para **cada mes do periodo configurado** (`DATE_INITIAL` a `DATE_FINAL`):
      1. Clica no link do mes/ano (`a.mes-ano-ref`, ex.: `01/2026`).
      2. Aguarda o botao **"Gerar arquivo"** (`#gerarTxt`) atualizar seu link
         para o mes selecionado.
      3. Clica em "Gerar arquivo" e intercepta o download disparado pelo
         navegador (o Playwright assume o papel da caixa de dialogo "Salvar
         como", salvando direto na pasta da clinica).
      4. Reabre o menu superior e repete para o proximo mes.

Nao adiciona, move nem exclui nada no portal - e somente leitura/download.

## Saida

| Diretorio | Conteudo |
|-----------|----------|
| `downloads/{Nome da Clinica}/ContaMedica/MM_YYYY.txt` | Demonstrativo de Conta Medica de cada mes |
| `downloads/{Nome da Clinica}/Pagamento/MM_YYYY.txt` | Demonstrativo de Pagamento de cada mes |
| `logs/` | Logs (Winston) |
| `screenshots/` | Reservado para screenshots de debug |

## Testes

```bash
npm test          # watch
npm run test:run  # uma vez
npm run test:coverage
```

Cobrem principalmente `buildMonthRange` (geracao do periodo de meses).

## Pontos de atencao

- **Link do "Demonstrativo de Pagamento" nao confirmado**: o `data-href`
  usado em `src/config/index.ts` (`DEMONSTRATIVOS.PAGAMENTO`) foi inferido a
  partir do padrao do "Demonstrativo de Conta Medica". Confirme o valor real
  inspecionando o menu do portal (botao direito > Inspecionar no link
  "Demonstrativo de Pagamento") e ajuste se necessario antes do primeiro uso
  em producao.
- **Bloqueio de conta**: assim como no portal Bradesco, varias tentativas de
  login invalidas podem bloquear o usuario. Em testes, rode com
  `LOGIN_MAX_ATTEMPTS=1`.
- **Selecao de mes/ano**: o codigo espera que o atributo `href` do botao
  "Gerar arquivo" (`#gerarTxt`) contenha o mes/ano escolhido (padrao
  observado: `..._MMYYYY.txt`) antes de clicar, para evitar baixar o arquivo
  do mes errado por causa de uma atualizacao assincrona da pagina.
