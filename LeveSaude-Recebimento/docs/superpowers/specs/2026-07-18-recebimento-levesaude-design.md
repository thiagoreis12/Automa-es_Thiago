# LeveSaude-Recebimento — Design

**Data:** 2026-07-18
**Portal:** Leve Saúde (sistema Solus) — `https://web.solus.levesaude.com.br/prestador/`
**Pasta:** `AUTOMACAO - ALEEVIA THIAGAO/LeveSaude-Recebimento/`

## 1. Objetivo

Dado um **período**, para cada **acesso** (credenciado) e cada **congênere** (operadora),
baixar de **todos os demonstrativos de pagamento** os **2 XMLs**:

- **XML do Demonstrativo de Pagamento**
- **XML do Demonstrativo de Análise de Contas**

Saída organizada por congênere, mais um **Excel por congênere** (1 linha por pagamento).
Somente leitura — o robô não envia nada ao portal.

Segue a diretriz da pasta AUTOMACAO (`aleevia-automacao-onboarding-operadora`): mapear
login/API ao vivo, **HTTP-puro quando dá**, browser só se o portal exigir. Modelo dos bots
`Assim-Recebimento` e `PortoSeguro-Recebimento`.

## 2. Mapa do portal (confirmado ao vivo em 2026-07-18)

Portal PHP Solus. Login de teste usado: PRONTOBABY (prestador código `27376402`).

- **Sessão:** parâmetro `idSessao` na URL **+ cookie de sessão**. Navegação "crua" fora do
  fluxo derruba para `index.php?erro=-1` (sessão inválida) — a sessão é rígida.
- **CSRF:** todo POST carrega um campo `csrf_token` (32 chars), presente como hidden em cada
  form (`form1`, `form2`, `formBusca`). Precisa ser raspado da página logada.
- **Login:** formulário simples **usuário + senha, SEM captcha**. O botão "Entrar" é
  `type=button` e dispara JS que submete o login. Endpoint/campos exatos a capturar no início
  do build (1 captura real).

### Fluxo dos alvos

Ambos ficam em **Relatórios → Demonstrativos → Demonstrativos de pagamentos**
(`demonstrativos.php`).

1. **Listar** = `POST demonstrativos.php?idSessao=…` via `form1`:
   - `executante` / `executante_id` — prestador
   - `tipoPesquisa` — filtro de data: `V` = Data do pagamento (**escolhido**), `P` = Data do
     crédito, `L` = Lote
   - `data_ini`, `data_fim` — período DD/MM/AAAA
   - `nLote`, `congenere` — congênere (ver valores abaixo)
   - `csrf_token`, `SubForm`, `enviar`
   - Resposta: **tabela HTML**, 1 linha por pagamento. Cada linha expõe um **`idPagamento`**
     (ex.: `383521165`) e colunas: Data do Vencimento, Lote(s), Lote Prestador, Referência,
     Crédito, Débito, Glosas, Outros Débitos, Líquido, Base IRRF, Base ISS, Data de Pagamento,
     Nota, Data de Programação.

2. **Por linha** (ações reveladas ao expandir "mostrar detalhes"), todas via JS que setam
   `form2` (`idPagamento`, `csrf_token`, `SubForm`, `opcaoImpressao`, …) e submetem:
   - `demonstrativoPgtoXML(id)` → `POST demonstrativoPgtoXmlTiss.php?idSessao=…`
     → **XML de pagamento** (resposta é **download de arquivo**, `Content-Disposition`).
   - `demonstrativoXML(id)` → `POST demonstrativoXmlTiss.php?idSessao=…`
     → **XML de análise de contas** (fluxo AJAX; a função checa `resp.erro`). O payload
       mínimo retornou vazio no teste — o endpoint espera o payload completo do `form2` e/ou
       um passo intermediário. **A resolver no início do build.**
   - Outras (fora de escopo): `demonstrativo(id)` = Demonstrativo Tiss
     (`demonstrativoPagtoTiss30.php`), `comprovante(id,'0')` = recibos, PDF, recurso de glosa.

### Congêneres (operadoras) no login mapeado

| Congênere | value |
|---|---|
| Todas as congêneres | (vazio) |
| CLIN - SIND DOS TRABALHADORES EM ASSEIO | `50242644` |
| LEVE SAUDE OPERADORA DE PLANOS DE SAUDE SA | `1` |
| RIO PAE - PLANO DE ASSISTENCIA ESPECIAL LTDA | `53822262` |

As congêneres disponíveis variam por acesso — o robô lê a lista do `<select>` da página, não
hardcoda.

## 3. Decisões de escopo (confirmadas pelo usuário)

- **Filtro de período:** por **Data do pagamento** (`tipoPesquisa=V`).
- **Acessos:** **múltiplos** (array multi-empresa, como Porto/Assim).
- **Saída:** **por congênere/operadora**.

## 4. Arquitetura

HTTP-puro com fallback de sessão via browser. Cada unidade tem uma responsabilidade só e é
testável isolada.

| Componente | Responsabilidade | Depende de |
|---|---|---|
| `config/companies.ts` | Lê `companies.local.json` (**array** de acessos). Deriva `id`, valida usuário/senha. | fs |
| `config/periodos.ts` | Período: CLI `--inicio/--fim` > `.env` (`PERIODO_INICIAL/FINAL`) > últimos 30 dias. Aceita DD/MM/AAAA e AAAA-MM-DD. | — |
| `services/HttpClient.ts` | Transporte HTTP com **cookie jar** + retry (429/502/503/504 e erros de conexão, backoff). GET/POST form-urlencoded; retorna texto ou bytes. | undici/fetch |
| `services/LeveClient.ts` | **Núcleo.** `login()` (POST user/senha → captura `idSessao` + cookie), `csrf()` (raspa `csrf_token`), `listarPagamentos(congenere, dtIni, dtFim)` (POST `form1` → parse HTML → `Pagamento[]`), `baixarPagamentoXml(idPagamento)`, `baixarAnaliseXml(idPagamento)`. | HttpClient, parser HTML |
| `services/HtmlParser.ts` | Extrai do HTML da tabela a lista de `Pagamento {idPagamento, congenere, vencimento, lote, lotedemonstrativoTissPrestador, credito, debito, glosas, liquido, dataPagamento, …}` e as opções de congênere do `<select>`. | node-html-parser/cheerio |
| `browser/LeveSession.ts` | **Fallback:** se o login HTTP-puro for barrado (anti-bot / JS-only), sobe Playwright headless, faz login com as credenciais do acesso, extrai `idSessao` + cookies e devolve pro HttpClient. Espelha `OrizonSession`. | playwright |
| `services/XlsxExporter.ts` | Excel por congênere (SheetJS), 1 linha por pagamento. | xlsx |
| `utils/*` | `sanitize` (nome de arquivo/pasta), `logger`, `retry`, `cli`, `menu` (seleção de prestador). | — |
| `index.ts` | Orquestra: para cada acesso → login → para cada congênere → listar → baixar 2 XML por pagamento → Excel. | tudo acima |

### Estratégia de login (HTTP-puro primeiro)

1. Tenta login **HTTP-puro**: POST das credenciais no endpoint de login (a capturar) →
   guarda o cookie de sessão + o `idSessao` retornado.
2. Se falhar (redirect pro site/erro, ou login exige JS não replicável): **fallback browser**
   headless semeia a sessão (login automático com as credenciais do próprio acesso) e devolve
   cookie + `idSessao`. Daí em diante tudo é HTTP.

O bot preenche as **próprias credenciais do usuário** (lidas do `companies.local.json`
gitignored) — automação de login permitida. Nunca contorna captcha (não há captcha).

## 5. Modelo de dados

```ts
interface Acesso {           // companies.local.json (array)
  id: string;                // apelido (deriva pasta)
  name: string;              // razão social
  usuario: string;
  senha: string;
}

interface Pagamento {
  idPagamento: string;       // ex.: "383521165"
  congenere: string;         // nome
  congenereValue: string;    // ex.: "1"
  vencimento: string;        // DD/MM/AAAA
  lote: string;
  credito: number; debito: number; glosas: number; liquido: number;
  dataPagamento: string;
  // demais colunas úteis da tabela
}
```

## 6. Saída (nomes determinísticos, sem timestamp)

```
downloads/{inicio}_a_{fim}/{credenciado}/{congenere}/
    pagamento/{idPagamento}.xml
    analise/{idPagamento}.xml
    demonstrativos_{congenere}.xlsx
```

Re-rodar o mesmo período **sobrescreve** (sem duplicar, nada é apagado).

## 7. CLI

```
npm run dev                                      # menu de prestador + período do .env/últimos 30d
npm run dev -- --company=<id> --inicio=DD/MM/AAAA --fim=DD/MM/AAAA
npm run dev -- --all --inicio=… --fim=…          # todos os acessos
```

Sem `--company`/`--all` num terminal interativo → menu de seleção de prestador.

## 8. Regras da pasta AUTOMACAO (mantidas)

- `companies.local.json`, `.env`, `.session.*.json`, `downloads/`, `samples/` **gitignored**.
- Nunca contornar captcha/anti-bot.
- Nomes de arquivo determinísticos (sem timestamp).
- Subpasta por empresa/congênere.
- Headless/100% automático quando o portal permitir.
- Registrar melhorias em `MELHORIAS-OPERADORAS.md` no mesmo commit (regra
  `aleevia-log-melhorias-operadoras`).

## 9. Testes

- `HtmlParser`: parse de um sample HTML da tabela → `Pagamento[]` correto (golden).
- `periodos`: prioridade CLI > .env > default; formatos de data.
- `companies`: array vs objeto único, validação.
- `sanitize`, `retry`, `cli`: unit.
- **e2e manual:** 1 competência real (usuário roda), conferir contagem × portal, validar que
  os XMLs abrem e batem com o padrão TISS.

## 10. Ordem de construção

1. Scaffold copiando a base do `Assim-Recebimento` (tsconfig, vitest, utils, logger).
2. `HttpClient` com cookie jar + retry.
3. **Login** — 1 captura real pra fechar endpoint/campos; HTTP-puro, fallback browser.
4. `listarPagamentos` + `HtmlParser` (parse da tabela) — validar contra a página real.
5. Download dos 2 XML por `idPagamento` — **fechar o payload do endpoint de análise**.
6. `XlsxExporter` por congênere.
7. `index.ts` (orquestração multi-acesso × congênere) + CLI/menu.
8. Validar e2e 1 competência; regras; commit (+ MELHORIAS-OPERADORAS.md).

## 11. Riscos / itens a resolver no início do build

- **Login HTTP-puro:** confirmar que o POST de login é replicável fora do browser (o botão é
  JS). Se não, usar o fallback browser (não bloqueia o projeto).
- **Endpoint de análise (`demonstrativoXmlTiss.php`):** o POST mínimo retornou vazio; precisa
  do payload completo do `form2` e/ou passo AJAX intermediário. Capturar a requisição real.
- **Rigidez de sessão:** manter cookie + `idSessao` + `csrf_token` coerentes; renovar se cair
  em `erro=-1`.
