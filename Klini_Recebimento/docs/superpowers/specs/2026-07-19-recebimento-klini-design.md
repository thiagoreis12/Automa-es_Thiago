# Recebimento-Klini — Design

**Data:** 2026-07-19
**Portal:** Klini Saúde — `https://portalplano.klinisaude.com.br/` (Java **Struts** + **DWR**, app em frames — `index.jsp` → `index_pls.jsp`)
**Pasta:** `AUTOMACAO - ALEEVIA THIAGAO/Recebimento-Klini/`

---

## REVISÃO pós-captura ao vivo (2026-07-19) — ESTA SEÇÃO SUPERSEDE o que houver de conflitante abaixo

Após o mapeamento ao vivo (ver `docs/PORTAL-KLINI.md`, tudo **CONFIRMADO**), a arquitetura ficou:

1. **Login: via BROWSER** (`KliniSession`, Playwright). O login passa por **DWR** + **reCAPTCHA condicional**
   (`obrigaRecaptcha`) → HTTP puro não vale a pena. Campos reais: `nmUsuario`, `dsSenha`, `tipoUsuario=E`,
   `<select name="prestador">`. Captura cookies (`JSESSIONID`) [+ `dwr.engine._scriptSessionId` p/ os PDFs].
   Depois do login, **os dados são HTTP puro** (mesmo modelo do LeveSaude).
2. **Multi-prestador (1 login → N prestadores):** o prestador é **escopo de sessão** (hidden
   `CD_PRESTADOR`/`NM_PRESTADOR`/`NR_SEQ_PRESTADOR`), escolhido no `<select name="prestador">` do login.
   Esta conta tem **2 prestadores** (IEP `30297899000117` + Prontobaby `33472200000104`). O bot **itera todos**
   os prestadores do select e gera **saída por prestador** (subpasta por empresa) — padrão Porto Seguro.
3. **Análise → CSV (núcleo)** — `pls_montarTelaDemonstrativoAnalise.action` devolve a **tabela no HTML do
   servidor** (raspagem **HTTP pura**). Campos: `protocolo, tipoGuia, vlApresentado, vlLiberado, status` (+ outros).
4. **Pagamento → CSV (decisão do usuário: opção B)** — `pls_montarTelaDemonstrativoPagamentoNovaTela.action`
   devolve a **tabela no HTML** (raspagem **HTTP pura**). Colunas: `Lote, Competência, Período, Título,
   Dt vencimento, Vl líquido`. (O PDF de pagamento vira **opcional**, não é o entregável padrão.)
5. **Filtro:** competência do usuário (MM/AAAA) → **datas `dtInicio`/`dtFinal` (DD/MM/AAAA)** no POST; +
   `ieStatus` (opcional) + `IE_ITENS_MANUAIS`.
6. **PDFs (pagamento e análise): OPT-IN (`--pdf`), via BROWSER.** O token do PDF (DWR `pls_menu.urlEncode` →
   `...action?relat=<token>`) é **browser-bound** (replay HTTP puro devolve null, testado). Com `--pdf`, o
   `KliniSession` mantém o browser aberto, **gera o token na página** (`montarRelatorioDemoPag` /
   `montarRelatorioAnaliseConta`, capturando a URL `relat=`) e o PDF é **baixado via HTTP**. Sem `--pdf`
   (padrão), **nada de browser após o login** — só os 2 CSVs.

**Entrega padrão:** por prestador, `analise.csv` + `pagamento.csv`. Com `--pdf`: também os PDFs.

---

## 1. Objetivo

Dado um **período de competência** e, para cada **acesso** (prestador), baixar do portal Klini
o **Recebimento** (o que a operadora pagou/analisou):

- **(a) Pagamento** — baixar os **PDFs** dos demonstrativos de pagamento por lote/competência.
- **(b) Análise** — **raspar os dados** do Demonstrativo de análise para **CSV**
  (protocolo, tipo de guia, Vl apresentado, Vl liberado, status) — o mais útil para conciliação —
  e, **opcionalmente**, baixar o PDF por linha.

Somente leitura. Segue a diretriz [[aleevia-automacao-onboarding-operadora]] (mapear login/API ao
vivo com **foco HTML+API → HTTP puro quando dá**; browser só se exigir; nunca contornar captcha;
nomes determinísticos; subpasta por prestador; secrets gitignored; validar e2e; commit; log de
melhorias). Reusa a infra dos bots existentes (Recebimento-LeveSaude / Assim / Porto).

## 2. Mapa do portal (confirmado ao vivo em 2026-07-19)

Login de teste: **Prestador Prontobaby** (Prontobaby Hospital Da Criança Ltda, usuário `PRONTOBABY`).
App Java **Struts** (`login.action`, `pls_*.action`, telas `pls_montarTela*`), servida dentro de
**frames** (`index.jsp` → frame `index_pls.jsp`). Chamadas tokenizadas via **DWR** (Direct Web
Remoting) — `POST /dwr/call/plaincall/<classe>.<metodo>.dwr`.

### 2.1 Login — HTTP puro (candidato) — **CONFIRMAR na Task 1**
- **Sem captcha / sem OTP** observado no fluxo (`obrigaRecaptcha=false`). Login é um `POST login.action`.
- **Risco a travar no build:** os **campos exatos** do POST (ex.: `usuario`/`senha` ou nomes Struts),
  e se há **hash client-side** da senha em JS antes do POST (comum em portais Struts antigos).
- **Plano A (preferido):** replicar `POST login.action` em HTTP puro (form + cookie de sessão
  `JSESSIONID`). **Plano B (fallback):** capturar a sessão via browser (padrão `LeveSession`) — só se
  o login exigir JS/hash não trivial. **Nunca** digitar credencial em campo web manualmente / nunca
  contornar captcha (não há captcha aqui de qualquer forma).
- **Regra de segurança:** as credenciais vêm do `companies.local.json` local (gitignored); o bot
  preenche as **próprias** credenciais do usuário. Nunca logar/echoar senha, `JSESSIONID` ou tokens.

### 2.2 Encoding
Portal Struts provável **ISO-8859-1 (latin1)** (como o Solus da Leve). **Confirmar na Task 1** e usar
o mesmo tratamento latin1 do `HttpClient` reusado.

### 2.3 (a) Pagamento — download de PDF via token DWR — **CONFIRMAR na Task 1**
Fluxo capturado ao vivo na tela **Contas médicas → Demonstrativo de retorno** (pagamento):

1. Enumerar os demonstrativos/lotes da competência (a tela lista os lotes com `nrSeqLote`).
2. Para baixar um PDF, o front faz um **`XHR POST /dwr/call/plaincall/pls_menu.urlEncode.dwr`**
   que devolve um **token** (o servidor gera; o token decodifica para algo como
   `<hash>#@#nrSeqLote=<lote>&ieFuncaoPagamento=<n>#@#<checksum>`), e então
   **`GET pls_imprimirDemonstrativoPagamento.action?relat=<token>`** devolve o **PDF**.
3. Como o token é **gerado pelo servidor** (não calculado no cliente), o fluxo é **reproduzível em
   HTTP puro**: basta ter o cookie de sessão, fazer o POST DWR (com o envelope DWR correto) para
   obter o token e então o GET do `.action`. **A travar no build:** o envelope exato do POST DWR
   (parâmetros `callCount`/`c0-*`/`batchId`/`scriptSessionId`) e o(s) valor(es) de `ieFuncaoPagamento`.

### 2.4 (b) Análise — tabela HTML server-rendered → CSV — **CONFIRMAR na Task 1**
Tela **Consultas → Demonstrativo de análise**. Filtros: **Mês de competência De/Até**, **Prestador**,
**Lote**, `ieStatus` (Em análise / Analisado / Liberado para pagamento / Pago / Recebido / Encerrado
sem pagamento), `IE_ITENS_MANUAIS` (Todos / Apenas apresentados / Apenas manuais). Botão **Consultar**.

- O **Consultar** faz um **`POST` numa ação Struts** (`pls_montarTela...` / `...DemonstrativoAnalise.action`)
  e a **resposta HTML já traz a tabela pronta** (linhas com protocolo, tipo de guia, Vl apresentado,
  Vl liberado, status). **Não** há API JSON separada — o dado está no HTML → **raspagem** (mesmo padrão
  `parsePagamentos`/`parseEnvios` dos bots LeveSaude).
- **A travar no build:** o **nome exato da `.action`** e os **campos do form** (nomes de competência,
  `ieStatus`, prestador, `SubForm`, csrf/token se houver), e os **índices/âncora das `<td>`** para o parser.
- **PDF por linha (opcional):** cada linha tem ação de PDF (provável mesmo padrão DWR-token do pagamento).
  Implementar como **flag opt-in** (`--analise-pdf`) — por padrão só o CSV.

### 2.5 Sem XML de retorno
Não há XML de retorno TISS para download no portal (o menu **Documentos TISS** é só **envio** via WS
SOAP — `tissSolicitacaoProcedimento`/`tissLoteGuias`/`tissVerificaElegibilidade`). Portanto o
Recebimento-Klini entrega **PDF (pagamento)** + **CSV (análise)**, não XML.

## 3. Decisões de escopo (confirmadas pelo usuário)

- **1c:** baixar **os dois** — Demonstrativo de **pagamento** (PDF) **e** de **análise** (dados).
- **2c:** buscar XML primeiro; **confirmado que não há XML de retorno** → Pagamento=PDF, Análise=CSV.
- **(a)** Pagamento → **PDFs** por lote/competência.
- **(b)** Análise → **CSV** (protocolo, tipo de guia, Vl apresentado, Vl liberado, status) +
  **PDF por linha opcional** (flag).
- Filtro por **competência** (Mês De/Até) + prestador + status; multi-acesso; nomes determinísticos;
  só leitura.

## 4. Arquitetura

Reusa o máximo do `Recebimento-LeveSaude` (mesmo esqueleto), com um `Client` novo para o Struts/DWR do
Klini. Cada unidade com 1 responsabilidade.

| Componente | Papel | Origem |
|---|---|---|
| `services/HttpClient.ts` | HTTP com cookie jar (`JSESSIONID`) + retry (latin1) + `postForm`/`getBuffer`/`postFormBuffer` | **cópia** do Recebimento-LeveSaude |
| `config/companies.ts` | acessos (array `id/name/usuario/senha`) do `companies.local.json` | **cópia** |
| `config/periodos.ts` | competência CLI>.env>default (mês corrente) — MM/AAAA → De/Até | **adaptado** (competência, não data) |
| `config/index.ts`, `utils/*` (logger, sanitize, cli, menu, retry) | infra | **cópia** |
| `services/HtmlParser.ts` | `parseForm` (reuso) + **`parseLotes(html)`** (lista pagamento) + **`parseAnalise(html): LinhaAnalise[]`** (novo) | novo parser Struts |
| `services/DwrClient.ts` | monta o envelope DWR, faz o POST `plaincall`, extrai o **token** da resposta | **novo** |
| `services/KliniClient.ts` | `login()`, `listarLotesPagamento(comp)`, `baixarPagamentoPdf(lote,dir)`, `listarAnalise(comp,status)`, `baixarAnalisePdf(linha,dir)` (opt-in) | **novo** |
| `services/downloads.ts` | blindagem por item (`baixarRecebimento`) + `relatorio-falhas.csv` + `escreverCsvAnalise(linhas,dir)` | **adaptado** do Recebimento |
| `browser/KliniSession.ts` | **só se** o login exigir JS (fallback Plano B) — captura `JSESSIONID` via Playwright | **novo, condicional** |
| `index.ts` | orquestra: acessos → login → (pagamento PDFs) + (análise CSV [+PDF]) → relatório | novo |

## 5. Modelo de dados

```ts
interface LotePagamento {
  nrSeqLote: string;       // ex.: "24211"
  competencia: string;     // "06/2026"
  ieFuncaoPagamento: string; // valor p/ o token DWR (ex.: "2")
  descricao?: string;      // rótulo do lote/demonstrativo, se disponível
}

interface LinhaAnalise {
  protocolo: string;       // ex.: "203412"
  tipoGuia: string;        // "Guia de resumo de Internação" | "Guia de SP/SADT" | ...
  vlApresentado: string;   // "1.234,56" (mantém formato do portal; CSV latin1)
  vlLiberado: string;      // "1.200,00"
  status: string;          // "Analisado" | "Liberado para pagamento" | "Pago" | ...
  competencia: string;     // "06/2026"
  idPdf?: string;          // âncora p/ o PDF opcional da linha (se houver)
}
```

## 6. Saída (nomes determinísticos, sem timestamp)

```
downloads/{competencia}/{Nome do Prestador}/
    pagamento/{nrSeqLote}.pdf                 # 1 PDF por lote de pagamento
    analise/analise.csv                       # CSV de todas as linhas da analise do periodo
    analise/{protocolo}.pdf                   # so com --analise-pdf (opt-in)
downloads/{competencia}/relatorio-falhas.csv  # so se houver falha (acesso;tipo;id;motivo)
```

- `{competencia}` = slug do período (ex.: `06-2026` ou `06-2026_a_06-2026`).
- `analise.csv` (separador `;`, latin1, cabeçalho):
  `protocolo;tipoGuia;vlApresentado;vlLiberado;status;competencia`.
- Re-rodar o mesmo período **sobrescreve** (sem duplicar).
- **Blindagem por item:** uma falha de download (um lote/linha) só vira linha no relatório, não
  derruba o acesso.

## 7. CLI

```
npm run dev                                            # menu de prestador + competencia do .env/mes corrente
npm run dev -- --company=<id> --competencia=MM/AAAA
npm run dev -- --company=<id> --de=MM/AAAA --ate=MM/AAAA
npm run dev -- --all --competencia=MM/AAAA             # todos os acessos
npm run dev -- ... --analise-pdf                       # tambem baixa o PDF por linha da analise
npm run dev -- ... --status=<cod>                      # filtra ieStatus (default: todos)
```
Sem `--company`/`--all` em terminal → menu de prestador. Filtro = competência.

## 8. Regras da pasta AUTOMACAO (mantidas)

- `companies.local.json`, `.env`, `.session.*.json`, `downloads/`, `samples/`, `screenshots/`,
  `node_modules/` **gitignored**.
- **Nunca** contornar captcha (não há captcha no Klini; se aparecer, parar e avisar).
- **Nunca** logar/echoar senha, `JSESSIONID`, token DWR.
- Nomes determinísticos; blindagem por item + `relatorio-falhas.csv`.
- Login HTTP puro se possível; browser (Playwright) só como fallback do Plano B.
- Registrar melhorias em `MELHORIAS-OPERADORAS.md`.

## 9. Testes

- `parseAnalise`: golden test (fixture com a `<tr>` real da tabela) → `LinhaAnalise[]` correto
  (incl. valores com vírgula/ponto e tipos de guia).
- `parseLotes`: golden test → `LotePagamento[]` (nrSeqLote + ieFuncaoPagamento).
- `DwrClient`: extrai o token de uma resposta DWR fixture; monta o envelope corretamente.
- `escreverCsvAnalise`: CSV com cabeçalho + escaping de `;`.
- `baixarRecebimento` (blindagem): fake client, falha só pula aquele item e vira linha no relatório.
- `periodos` (competência MM/AAAA → De/Até + slug), `companies`, `sanitize`, `HttpClient`: reuso/adaptação.
- **e2e:** 1 acesso/competência real (Prontobaby, junho/2026) — conferir contagem de PDFs de pagamento
  × portal, e o CSV da análise × a tabela do portal.

## 10. Ordem de construção (resumo — detalhe no plano)

1. **Scaffold + captura ao vivo (Task 1):** copiar infra do Recebimento-LeveSaude; **capturar 1 login,
   1 Consultar da análise e 1 download de PDF reais** para travar: campos de login (e latin1), nome+campos
   da `.action` da análise, envelope DWR + `pls_imprimirDemonstrativoPagamento.action`. Salvar samples.
2. `parseAnalise` + `parseLotes` (parsers Struts) + golden tests.
3. `DwrClient` (envelope + extração do token) + teste.
4. `KliniClient.login` (Plano A HTTP; fallback browser só se necessário) + `listarLotesPagamento` +
   `listarAnalise` — validar que os POST retornam as linhas.
5. `baixarPagamentoPdf` (token DWR → `.action` → PDF) + `baixarAnalisePdf` (opt-in).
6. Saída (`analise.csv` + PDFs por status/pasta) + blindagem/`relatorio-falhas.csv`.
7. `index.ts` (multi-acesso) + CLI/menu.
8. Validar e2e (Prontobaby, junho/2026); regras; commit (+ `MELHORIAS-OPERADORAS.md`).

## 11. Riscos / a resolver no início do build

- **Login HTTP puro vs browser:** o maior risco. Se `login.action` exigir hash JS/JS não trivial,
  cai para o fallback `KliniSession` (Playwright) — decidir na Task 1 com a captura real.
- **Envelope DWR:** reproduzir o `POST plaincall` em HTTP puro (parâmetros de sessão DWR); se o
  `scriptSessionId` for exigido e amarrado ao browser, avaliar obtê-lo via `GET /dwr/engine.js`/handshake.
- **Nome/campos exatos da `.action` da análise** e **índices das `<td>`** do parser — travar com o HTML real.
- **Enumerar lotes de pagamento** da competência (de onde sai a lista de `nrSeqLote` + `ieFuncaoPagamento`).
- **Volume**: download sequencial de PDFs; blindagem por item garante que falhas isoladas não derrubam o lote.
```

