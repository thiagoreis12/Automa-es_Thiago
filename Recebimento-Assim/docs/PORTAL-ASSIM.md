# Portal ASSIM Saúde — Engenharia reversa (Portal TISS / Caché CSP)

> Documento vivo do mapeamento do portal, para desenhar o bot sem chutar rota/campo.
> Base do projeto: copiado de `Recebimento-Cassi` (base limpa, sem Admin API/banco).

## Stack e arquitetura

- **URL base:** `https://sirius.assim.com.br/assimcsp/tei/`
- **Página de entrada:** `faturamento.csp` (title: `ASSIM - PortalTISS`)
- **Tecnologia:** InterSystems **Caché CSP** — páginas `.csp`/`.cls` **renderizadas no servidor**.
- **Navegação = POST por ação.** Cada tela tem um form com um campo oculto `evento`.
  A função JS global despacha a ação:

  ```js
  function executar(valor, form) {
    document.forms[form].evento.value = valor;
    document.forms[form].submit();
  }
  ```

  Ou seja, toda ação é um **POST** para a `action` da form com `evento=<nome-da-acao>`.
  Para mapear qualquer tela: achar as chamadas `executar("X", "form")` + a `action` da form.

- **GOTCHA CRÍTICO — ABA/SESSÃO ÚNICA:** o portal só permite **uma aba do sistema aberta**.
  Abrir uma 2ª aba redireciona para `bloqueio.csp` com a mensagem
  *"Você só pode ter uma aba do sistema aberta."* → o bot precisa rodar **isolado**
  (portal fechado no navegador do usuário durante a execução). Parente do "sessão única" da Porto.

## Login (MAPEADO)

- **Form:** `name="login"`, `action="/assimcsp/tei/faturamento.csp"`, `method=POST`.
- **Campos:**
  | campo | tipo | papel |
  |-------|------|-------|
  | `IUid` | hidden | **token de sessão/CSRF** — raspar fresco do GET da página |
  | `evento` | hidden | vazio no load; setado por `executar("entrar","login")` → `entrar` |
  | `login` | text | número do **credenciado** (ex.: `20346`) — NÃO é CPF |
  | `password` | password | senha |
  | `dental` | checkbox | alterna plano Dental (on/off) |
  | `enviar` | hidden | `S` |
  | `Entrar` | submit | `onclick="executar('entrar', this.form.name)"` |

- **Receita do bot:**
  1. `GET /assimcsp/tei/faturamento.csp` → raspar `IUid` da form de login.
  2. `POST /assimcsp/tei/faturamento.csp` com
     `IUid=<token>&evento=entrar&login=<credenciado>&password=<senha>&dental=<on|off>&enviar=S`.
  3. Resposta = página pós-login (menu do portal).

- **Sem captcha** (login simples credenciado+senha, como a Porto).

## Menu pós-login (MAPEADO)

Credenciado logado no teste: `20346 - PRONTOBABY HOSPITAL DA CRIANCA LTDA`.
Barra de menu (todos POST no mesmo `faturamento.csp`, só muda o `evento`):

| Item | evento |
|------|--------|
| Importar | `importar` |
| Consulta Dados | `movimentacao` |
| Consultar XML Removidos | `exConsulta` |
| **Demonstrativos** | **`demonstrativo`** |
| Faturamento/Internação | `consultar` |
| Cadastrar Protocolos | `CapaProc` |
| Consultar Protocolos | `protocoloEntrega` |

## Demonstrativo Análise de Conta (MAPEADO ponta a ponta)

**Tela** (`evento=demonstrativo`): "Demonstrativo Análise Conta". Form `A003M001I001E005`
(POST `faturamento.csp`), campos:
- `selHospital=20346` (credenciado) · `selHospitalnome` (nome)
- `anoMes` = competência **`YYYYMM`** (select, 49 meses ~ago/2022→atual; opção vazia = "Mes do Envio")
- `lote`, `sequencial` (ocultos, vazios na busca)
- botão **Buscar** (listener em JS externo; dispara carregamento ASSÍNCRONO — troca o
  spinner `/carregando.gif` pela lista quando pronto).

**Buscar → lista** (tabela no DOM): colunas **Protocolo · Processo · Lote · Sequencial ·
Tipo da guia · Versão**. Ex. real (06/2026, 3 itens): protocolo `000007242606`, processo
`JE52635`, lote `12869`, seq `15179`, tipo `guiaResumoInternacao`.

**Cada linha** chama `retornaDemonstrativoAnaliseConta(cred, protocolo)`:
```js
st = cspHttpServerMethod('<token128>', cred, protocolo);   // HyperEvent Caché
// st = "status|msg^caminho"
if (status == "00") window.open("https://sirius.assim.com.br/" + caminho);
else alert("Este demonstrativo não está disponível no momento");
```
- **HyperEvent** = `POST /assimcsp/tei/%CSP.Broker.cls` (broker padrão InterSystems).
  `cspHttpServerMethod(method, ...args)` → `cspIntHttpServerMethod` (lib `cspxmlhttp.js`).
  O `method` é um **token de 128 chars** gerado por página (raspar do HTML/JS).
- **Retorno real:** `00|Demonstrativo Disponivel.^tissdmr/analiseconta/DMR_20346_20260717_002641_000000012869.zip`
- **Arquivo = ZIP gerado sob demanda:**
  `https://sirius.assim.com.br/tissdmr/analiseconta/DMR_{cred}_{YYYYMMDD}_{HHMMSS}_{lote:12}.zip`
  (o `002641`=hora da geração; `000000012869`=lote 12869 zero-pad 12). Dentro: XML TISS
  (a confirmar no 1º download — provável `demonstrativoAnaliseConta`, como Porto/Sula).

## Demonstrativo de Pagamento (função irmã, MAPEADA)

`retornaDemonstrativoPagamento(hospital, dtPgto, data)` — mesmo mecanismo (broker → status^path
→ ZIP), mas indexado por **data de pagamento** (`dtPgto`), não protocolo. Token próprio (128 chars).
Provável caminho `tissdmr/pagamento/...`. Tela/`evento` da lista de Pagamento ainda a mapear
(a barra tem só "Demonstrativos"; pode haver submenu/segunda tela). XML TISS `demonstrativoPagamento`.

## GOTCHAS confirmados ao vivo

- **ABA/SESSÃO ÚNICA:** 2ª aba → `bloqueio.csp`. Bot roda isolado; portal fechado no navegador.
- **`alert()` nativo em mês SEM dados:** Buscar num mês vazio dispara um alerta nativo do
  navegador ("sem dados"/"não disponível"). Isso **BLOQUEIA** automação (Playwright: registrar
  `page.on('dialog', d => d.accept())` senão trava). Foi o que travou a inspeção via extensão.
- **`IUid` NÃO é segredo:** é ID de tela estruturado (`A003.M001.I001.E005`).
- **Buscar é assíncrono** (spinner → lista); esperar a tabela render (não o `carregando.gif`).
- Webservices SOAP TISS existem (`webserver.assim.com.br/wstiss_producao`) mas são p/ ENVIO
  de faturamento, não recebimento de demonstrativo.

## Decisão de arquitetura (PENDENTE escolha do usuário)

- **(A) 100% HTTP (like Bradesco):** login POST → demonstrativo POST → Buscar POST (raspa
  lista+token) → replica o HyperEvent `%CSP.Broker.cls` → pega path → GET ZIP → extrai XML.
  Mais rápido/headless, mas exige **reverter o formato do broker Caché** (token+sessão CSPCHD) — risco.
- **(B) Híbrido:** Playwright loga + Buscar + raspa lista; por protocolo chama o PRÓPRIO
  `cspHttpServerMethod` via `page.evaluate` p/ obter o path; baixa o ZIP via HTTP; extrai XML.
  Reusa o broker do portal (sem reimplementar), robusto; ainda é "API" p/ o dado (ZIP direto).
  O download do ZIP em si é HTTP puro.

## XML da Análise CONFIRMADO (1 ZIP baixado — samples/analise_extraido/)

ZIP (`DMR_20346_..._12869.zip`, ~4.7KB) contém **1 XML** (~62KB). É TISS puro
`DEMONSTRATIVO_ANALISE_CONTA`, **padrão 4.01.00**, namespace `ans:`, encoding `iso-8859-1`
— **estrutura idêntica à do Porto/Sulamérica** (parser = port do `XmlExtractor` do Porto):
```
ans:mensagemTISS
  ans:cabecalho (tipoTransacao=DEMONSTRATIVO_ANALISE_CONTA, registroANS origem, destino=cod prestador, Padrao 4.01.00)
  ans:operadoraParaPrestador > ans:demonstrativosRetorno > ans:demonstrativoAnaliseConta
    ans:cabecalhoDemonstrativo (numeroDemonstrativo=JE52635, nomeOperadora, numeroCNPJ, dataEmissao)
    ans:dadosPrestador > dadosContratado (codigoPrestadorNaOperadora=20346) + CNES
    ans:dadosConta > ans:dadosProtocolo (numeroLotePrestador=12869, numeroProtocolo=000007242606, dataProtocolo, situacaoProtocolo)
      ans:relacaoGuias (numeroGuiaPrestador/Operadora, senha, numeroCarteira, dataInicioFat, situacaoGuia)
        ans:detalhesGuia[] (sequencialItem, dataRealizacao, procedimento{codigoTabela,codigoProcedimento,descricaoProcedimento}, grauParticipacao, qtdExecutada, valorInformado, valorProcessado, valorLiberado)
        ans:relacaoGlosa[] (tipoGlosa, valorGlosa) + valor{Informado,Processado,Liberado,Glosa}Guia + motivoGlosaGuia
      valor{Informado,Processado,Liberado,Glosa}Protocolo
    valor{Informado,Processado,Liberado,Glosa}Geral
```
Ex.: 85 detalhesGuia, 2 guias, 8 glosas. Campos financeiros (informado/processado/liberado/glosa)
em nível de item, guia, protocolo e geral — dado rico p/ conciliação.

## Demonstrativo de Pagamento — API EXISTE, mas UI desabilitada p/ o prestador + download bloqueado

A tela de Demonstrativo tem, no JS, um seletor de tipo `.dvChoice` com DUAS opções:
`demAnaConta` (Análise) e **`demPagament`** (Pagamento), cada uma com seu form
(`#demAlCt`/`#btBscAlCt` e `#demPagt`/`#btBscPagt`). MAS o servidor renderiza p/ o credenciado
20346 **só a parte de Análise** — os elementos de Pagamento (`#demPagt`, `#btBscPagt`,
`.dvChoice demPagament`) **não existem no DOM**. Ou seja, Pagamento é **server-side gated**.

Chamando os brokers direto (mesmos que a UI usaria):
- **Listar datas de pagamento:** `cspHttpServerMethod('<listTokenPag 108ch>', hospital, anoMes)`
  → `hospital#DDMMYYYY^...` (data de pagamento). Varrendo 2024–2026: **quase tudo VAZIO**;
  só **202512** retornou `20346#30122025` (1 pagamento em 30/12/2025). Muito esparso p/ esse prestador.
- **Baixar o ZIP:** `retornaDemonstrativoPagamento(hospital, dtPgto, data)` →
  `cspHttpServerMethod('<tokenPag 128ch>', hospital, dtPgto, data)` → `status^path`.
  Testado p/ 30/12/2025 em TODOS os formatos óbvios de `data` (202512, 20251230, 202601, 202511,
  12/2025, 2025, 30/12/2025, swap) → sempre **`04 Periodo Demonstrativo Invalido`**; `data` vazio
  → `01 Parametro Invalido`. O valor EXATO de `data` viria do form `#demPagt` (que NÃO é
  renderizado p/ 20346), então não dá p/ observá-lo aqui.

**Datas de pagamento achadas na listagem (varredura 2024–2026):** só 2, ambas 2025 —
`202509` → **12/09/2025**, `202512` → **30/12/2025**. Todo o resto vazio (nada em 2026).

**Download BARRADO:** `retornaDemonstrativoPagamento` p/ AMBAS as datas, em todos os formatos de
`data` (anoMes, YYYYMMDD, a própria data, swap, etc.) → sempre `04 Periodo Demonstrativo Invalido`
(vazio → `01 Parametro Invalido`). Não é específico da data → é **restrição server-side** (a feature
não está habilitada p/ o credenciado 20346; a validação de "período" espera um valor que só a tela
`#demPagt` (não renderizada) forneceria).

O XML de Análise **NÃO traz data de pagamento** (só emissão/protocolo/realização) — pagamento só
existe no demonstrativo separado, como nas outras operadoras.

**Conclusão honesta:** o caminho de API do Pagamento existe e é análogo ao da Análise, mas p/ o
credenciado 20346 é **inacessível agora** (download server-gated). **REVISITAR com outro prestador
da Assim que tenha a tela de Pagamento habilitada** (o usuário tem outros) — aí capturamos o `data`
real. **NÃO é bloqueante** — Análise é o dado principal e está 100%.

## Decisão de arquitetura — RECOMENDADO (A) 100% HTTP

O broker é trivial (`POST %CSP.Broker.cls`, body `WARGC/WEVENT/WARG_i`, sessão via cookie),
então HTTP puro é viável e limpo (à la Bradesco). Risco residual: CSPCHD (descobre no 1º run).

## Implementação — status

- [x] Baixar 1 ZIP real e confirmar XML (Análise) → estrutura TISS = Porto. FEITO.
- [x] **`XmlExtractor.ts`** (port do Porto, array-safe) — VALIDADO contra o XML real:
      85 procedimentos, Σ informado R$17.631,76 / liberado R$17.406,46 / glosa R$225,30.
- [x] **`XlsxExporter.ts`** (port do Porto, nome determinístico) — gera XLSX 85 linhas. Validado.
- [x] `src/scripts/validarSample.ts` — roda o pipeline contra `samples/analise_extraido/` (sem rede).
- [x] **`AssimClient` (HTTP)** — login (GET raspa IUid → POST `evento=entrar`) → `evento=demonstrativo`
      (raspa tokens item/list por-sessão) → `listarMes` (broker → `parseAnaliseList`) → `caminhoDemonstrativo`
      (broker → status^path) → `baixarDemonstrativo` (GET ZIP → adm-zip extrai XML). FEITO.
- [x] **`ApiClient`** — HTTP puro c/ cookie jar próprio + redirect manual (captura Set-Cookie do Caché) + retry.
- [x] **`html.ts`** — `parseForm`, `extractAnaliseTokens`, `extractBrokerReturn` (envelope `#OK`), `parseAnaliseList`.
      Testado (35 testes verdes, fixtures reais do envelope/lista).
- [x] `config/companies.ts` (loader {credenciado, password, dental, nome, cnpj}) + `config/periodos.ts` (YYYYMM sweep).
- [x] `index.ts` — orquestra login → por empresa → por mês → lista → baixa ZIPs → extrai → XLSX
      (downloads/{nome}/, nomes determinísticos — regras do projeto).
- [x] Limpou o scaffold herdado da Cassi (browser/pages/services não usados).
- [ ] **VALIDAR E2E** com credenciais reais (companies.local.json) — login + download reais. **PENDENTE (usuário roda).**
- [ ] Broker: o corpo é `WARGC/WEVENT/WARG_i` (SEM CSPCHD no browser) → esperamos que o cookie baste.
      Se o 1º run der erro de sessão no broker, raspar/incluir CSPCHD.

## Formato do broker (confirmado ao vivo)

- **POST** `/assimcsp/tei/%25CSP.Broker.cls`, body `WARGC=<n>&WEVENT=<token>&WARG_1=..&WARG_2=..`
  (WEVENT raw; WARG_i encodeURIComponent). Sessão via cookie CSPSESSIONID.
- **Resposta** = envelope HyperEvent linha a linha (CRLF): `<header>\r\n#R\r\n\r\n#OK\r\n<VALOR>\r\n`.
  O valor vem após `#OK`.
- **Lista Análise** (raw): `protocolo#tipoGuia#numeroDemonstrativo#p#anoMes##lote#seq^...`
- **Item Análise** (raw): `00|Demonstrativo Disponivel.^tissdmr/analiseconta/DMR_{cred}_{YYYYMMDD}_{HHMMSS}_{lote12}.zip`

## Pagamento — REVISITAR com outro prestador (server-gated p/ 20346)

Ver seção "Demonstrativo de Pagamento" acima. O código do bot deve deixar o gancho pronto
(list broker + item broker + ZIP `tissdmr/pagamento/`), mas só dá p/ fechar o parâmetro `data`
com um prestador que tenha a tela `#demPagt` habilitada.
