# Portal Klini Saúde — mapeamento HTTP (captura ao vivo)

**Base:** `https://portalplano.klinisaude.com.br` — Java **Struts** + **DWR**, app em **frames**
(`index.jsp` → frame `index_pls.jsp`). Login de teste: Prestador **Prontobaby**.

> Documento preenchido na Task 1 (captura ao vivo dirigida pelo controlador). Cada seção marca
> o que foi **CONFIRMADO** vs o que ficou **assumido**. Nunca colar valores de cookie/senha/token.

## 1. Encoding
- [ ] Confirmar: latin1 (ISO-8859-1)? (esperado, portal legado). Tratamento via `TextDecoder('latin1')` no HttpClient.

## 2. Login — CONFIRMADO (2026-07-19)
- Form `name="Login"`, `action="login.action"`, `onsubmit="return false;"` (o submit é por JS).
- Campos: **`nmUsuario`** (text, usuário), **`dsSenha`** (password), **`tipoUsuario`** (select, ='E' = estabelecimento/prestador),
  **`prestador`** (select), hidden `cdEstabelecimentoPortal`, `ieAutenticacaoTws` (+ campos de troca de senha).
- Botão **Entrar** → `verificarRegras(false)`.
- **NÃO há hash JS da senha** (nenhum md5/sha/crypto sobre `dsSenha`).
- O login **passa por DWR** (`dwr/interface/montarLogin.js`) — não é um POST de form simples.
- **reCAPTCHA carregado** (script gstatic) mas **condicional** a um flag `obrigaRecaptcha` (elemento no DOM);
  `grecaptcha.execute` não é chamado direto no `plsLogin.js`. Badge não visível no momento.
- **DECISÃO: Plano B — login via BROWSER (`KliniSession`, Playwright).** Motivo: fluxo via DWR + recaptcha
  condicional torna o HTTP puro frágil/arriscado; mesmo padrão do LeveSaude (login browser, **dados HTTP puro**).
  Seletores p/ o `KliniSession`: `#nmUsuario`, `#dsSenha`, garantir `tipoUsuario=E`, clicar o botão "Entrar"
  (dispara `verificarRegras(false)`), aguardar carregar o menu (frame `principal` deixa de mostrar `montaTelaLogin`).
- Cookie de sessão: `JSESSIONID` (Java) — confirmar o nome exato ao capturar 1 login logado.
- **Decisão:** Plano A (HTTP) ☐  |  **Plano B (browser) ☑**

## 2b. Multi-prestador (1 login → N prestadores) — CONFIRMADO
- Esta conta tem **2 prestadores**: IEP Instituto De Especialidades Pediatricas (CNPJ 30297899000117)
  e Prontobaby Hospital Da Crianca (CNPJ 33472200000104). Usuário quer **os dados dos 2**.
- O prestador é **escopo de SESSÃO** — nas telas de demonstrativo os campos `CD_PRESTADOR`,
  `NM_PRESTADOR`, `NR_SEQ_PRESTADOR` são **hidden** (setados pela sessão), NÃO um dropdown na tela.
- A escolha do prestador é no **login** (`<select name="prestador">` do form Login lista os N prestadores).
- **Estratégia (= Porto Seguro):** iterar os prestadores do select de login; para cada um estabelecer a
  sessão (re-login escolhendo o prestador) e rodar a extração; **saída em subpasta por prestador**.
  (A CONFIRMAR no build: se há "trocar prestador" em sessão, mais leve que re-login.)

## 3. Demonstrativo de análise — CONFIRMADO (HTTP puro, server-HTML)
- Ação: **`/pls_montarTelaDemonstrativoAnalise.action?ieGeraLogAcesso=S`**. GET já traz a **tabela
  renderizada no HTML do servidor** (111KB, 40 `<tr>`, colunas protocolo/tipo guia/apresentado/liberado/status
  presentes) → **RASPAGEM HTTP funciona** (é o entregável principal, o CSV).
- Filtro (POST na mesma ação): **`dtInicio`**/**`dtFinal`** (datas **DD/MM/AAAA**), **`ieStatus`**
  (select 7 opções: ''=todos, 5=Analisado aguardando liberação, 2=Em análise, 4=Encerrado sem pagamento,
  + Liberado/Pago/Recebido), **`IE_ITENS_MANUAIS`** (3 opções), hidden `CD_PRESTADOR`/`NM_PRESTADOR`/`NR_SEQ_PRESTADOR`.
- PDF por linha (opt-in): função **`montarRelatorioAnaliseConta(...)`** (mesmo padrão DWR do pagamento).
- **Colunas da tabela (10, CONFIRMADO):** `0=Todos(checkbox) | 1=Lote | 2=Protocolo | 3=Origem |
  4=Mês comp | 5=Prestador | 6=Tipo de guia | 7=Vl apresent | 8=Vl liberado | 9=Status do protocolo`.
  → `parseAnalise` pega: protocolo=col2, tipoGuia=col6, vlApresentado=col7, vlLiberado=col8, status=col9
  (+ lote=col1, mesComp=col4). Linhas de dados ancoradas em `montarRelatorioAnaliseConta`.
- Fixture: salvar `src/services/__tests__/fixtures/analise-consulta.html` (ANONIMIZAR se tiver PHI).

## 4. Demonstrativo de pagamento — CONFIRMADO (HTTP puro, server-HTML)
- Ação: **`/pls_montarTelaDemonstrativoPagamentoNovaTela.action?ieGeraLogAcesso=S`**. GET já traz a
  **tabela no HTML** (lote 24211 presente, headers Competência/Vl líquido) → **RASPAGEM HTTP funciona**.
- **Colunas da tabela (7, CONFIRMADO):** `0=(ações) | 1=Lote | 2=Competência | 3=Período | 4=Título |
  5=Dt vencimento | 6=Vl líquido`. Linhas de dados ancoradas em `montarRelatorioDemoPag`.
- Filtro "Mês de competência": **datas DD/MM/AAAA De/Até** (mesmo `dtInicio`/`dtFinal`) + `Título`.
- PDF por linha: função **`montarRelatorioDemoPag(...)`**, que internamente faz o DWR com
  `c0-param0 = nrSeqLote=<lote>&ieFuncaoPagamento=2`. Recibo: `imprimirReciboPagamentoProducaoMedica`.
- Fixture: `src/services/__tests__/fixtures/pagamento-lotes.html`.

## 5. Download do PDF (DWR) — CONFIRMADO envelope, mas token é BROWSER-BOUND
- POST `/dwr/call/plaincall/pls_menu.urlEncode.dwr` (Content-Type text/plain), corpo REAL capturado:
  ```
  callCount=1
  nextReverseAjaxIndex=0
  c0-scriptName=pls_menu
  c0-methodName=urlEncode
  c0-id=0
  c0-param0=string:<encodeURIComponent("nrSeqLote=24211&ieFuncaoPagamento=2")>
  batchId=0
  instanceId=0
  page=<encodeURIComponent("/pls_montarTelaDemonstrativoPagamentoNovaTela.action?ieGeraLogAcesso=S")>
  scriptSessionId=<dwr.engine._scriptSessionId, 53 chars>
  ```
- Resposta: `//#DWR-INSERT //#DWR-REPLY ... dwr.engine._remoteHandleCallback('0','0',"<token>")`.
- GET final: `/pls_imprimirDemonstrativoPagamento.action?relat=<token>` → PDF.
- **PROBLEMA (testado ao vivo):** replicar o POST DWR por `fetch` HTTP puro — mesmo com o
  `scriptSessionId` real (53) — devolve **DWR-REPLY sem `_remoteHandleCallback` (resultado null, 280 bytes)**.
  Com scriptSessionId dummy: idem. Ou seja o token **só é gerado no contexto DWR ativo da página** (browser).
- **DECISÃO:** o token do PDF é **gerado no browser** (a sessão já está aberta p/ o login): abrir a
  `.action` da tela, chamar a função da página (`montarRelatorioDemoPag`/`montarRelatorioAnaliseConta`)
  ou o DWR da página, **capturar a URL `...action?relat=<token>`**, e então **baixar o PDF via HTTP**
  (GET com os cookies). Listagem + CSV continuam **HTTP puro**; só o token do PDF usa o browser.

## 6. Resultado e2e (preencher na Task 9)
- Competência testada: —
- Nº de lotes/PDFs de pagamento × portal (por prestador): —
- Nº de linhas do CSV da análise × portal (por prestador): —
