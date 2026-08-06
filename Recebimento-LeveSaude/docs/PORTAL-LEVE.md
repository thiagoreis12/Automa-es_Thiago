# Portal Leve Saúde (Solus) — engenharia reversa

Mapeado ao vivo em 2026-07-18 (prestador PRONTOBABY, código 27376402).
Base: `https://web.solus.levesaude.com.br` — prestador em `/prestador/`.

## Sessão

- `idSessao` (hex de 32) na URL de toda página autenticada, **+ cookie** de sessão.
- Navegação "crua"/sessão ociosa cai em `index.php?erro=-1`.
- Todo POST carrega `csrf_token` (hidden de 32 chars, raspado da página logada).

## Login — **exige navegador** (não replicável em HTTP puro)

`index.php` → form `form1` (POST), campos **`operador`** (login) + **`senha`**, botão
`#entrar` com `onclick="efetuaLogin()"`.

`efetuaLogin()` faz:
1. `await criptografia(<chave>, operador)` e `await criptografia(<chave>, senha)` —
   **AES via `crypto.subtle`** (Web Crypto), chave embutida na página.
2. `conteudo = btoa(operadorCript + ':' + senhaCript)` (base64).
3. `$.post('../comum/processaLogin.php?idSessao=', { area, operacao, att_cadastral,
   conteudo, recaptcha, operador:'', senha:'' })` → resposta JSON `{erro, url}`.
4. Sucesso → `window.location.href = resposta.url` (= `principal.php?idSessao=...`).

**reCAPTCHA v3 ativo** (`grecaptcha` + scripts do Google carregados; o POST manda um
token `recaptcha`). Por isso o login **não** é feito em HTTP puro — deixamos a página
gerar o token. `browser/LeveSession.ts` preenche `#operador`/`#senha`, clica `#entrar`,
espera `principal.php?idSessao=` e captura `idSessao` + cookies (+ csrf). Headless
primeiro; se o reCAPTCHA/anti-bot barrar, reabre em janela (headed). Consequência: o
login **não é 100% headless garantido** (o reCAPTCHA v3 pode dar score baixo em headless).

## Listar demonstrativos de pagamento — HTTP puro

`POST /prestador/demonstrativos.php?idSessao=X` via form `form1`. Campos (confirmados ao
vivo): `csrf_token`, **`SubForm=S`**, `executante`, `executante_id`, `tipoPesquisa`,
`data_ini`, `data_fim`, `nLote`, `congenere`, **`enviar=Listar`**.

- **`enviar` DEVE ser `Listar`** (o botão é `<input type=submit name=enviar value="Listar">`;
  o servidor checa esse valor — `enviar=1` retorna **vazio**). `SubForm=S`.
- `tipoPesquisa`: `V` = Data do pagamento (usado), `P` = Data do crédito, `L` = Lote.
- `data_ini`/`data_fim`: DD/MM/AAAA.
- **`congenere`: o FILTRO por congênere específica retorna 0** (confirmado ao vivo para os
  3 valores) — use **`congenere=''` (Todas)** para trazer todos os pagamentos. As
  congêneres do `<select>` servem só de contexto/log.

Resposta: tabela HTML, 1 linha por pagamento. O id do pagamento é o **`ppre`** (ex.:
`383521165`), presente nos `onclick` das ações (`demonstrativoPgtoXML('<ppre>')`).
Obs.: as colunas de valor/data ficam numa linha/tabela separada da linha do `onclick` —
o parser extrai o `ppre` de forma confiável; colunas do Excel podem ficar incompletas.

## Download 1 — Demonstrativo de PAGAMENTO (síncrono, 3 passos)

1. `POST /prestador/demonstrativoPgtoXmlTiss.php?idSessao=X` via form2:
   **`ppre=<id>`**, **`SubForm=S`**, `csrf_token`, e os demais campos do form2 vazios
   (`matmed, ordenacao, cc, ca, pres2, venc, lo, lp, px, nf, te, idLote, idLote2, enviar,
   idPagamento, opcaoImpressao, listar-auto`).
2. Resposta = HTML `<script>window.location='/temp/demonstrativoPgtoXml_<id>.zip?idSessao=X&csrf_token=X&SubForm=...'</script>`.
3. `GET` dessa URL → **ZIP** → extrair o `.xml` de dentro.

## Download 2 — Demonstrativo de ANÁLISE DE CONTAS (assíncrono / fila)

Não sai na hora — é enfileirado e processado. `demonstrativoXML(id)` abre um modal
"Aguarde…" e faz polling.

1. **Enfileira:** `POST /prestador/demonstrativoXmlTiss.php?idSessao=X` com
   **`selected_ppre=<ppre>`** → JSON (`{erro}` se recusado). Não precisa de csrf.
2. **Poll** (`iniciarPollingXml`, `setInterval` 10s): `GET /prestador/demonstrativoXmlTiss.php?
   idSessao=X&check_ppre=<ppre>` → JSON `{status, id, erro}`.
   - `status`: **`I`** = em processamento (continuar), **`E`** = erro, **`F`** = finalizado
     → o **`id`** desta resposta é o `download_id`.
3. **Download** (quando `F`): `GET .../demonstrativoXmlTiss.php?idSessao=X&download_id=<id>&ppre=<ppre>`
   → **ZIP com VÁRIOS `.xml`** (1 por lote/conta — ex.: barra/junho = 6) → extrair **todos**,
   com os nomes originais (`demonstrativo_<conta>_<n>_<i>.xml`).

> **⚠️ O ZIP da análise contém MÚLTIPLOS XML** — não pegar só o primeiro. (O ZIP do
> pagamento tem 1 só: `demonstrativoPgtoXml_<ppre>.xml`.) `extrairTodosXml` extrai todos.
>
> **CONFIRMADO e2e (2026-07-18):** validado ponta a ponta (pb, barra) — os XML são TISS
> v4.02.00 reais (`DEMONSTRATIVO_PAGAMENTO` / `DEMONSTRATIVO_ANALISE_CONTA`) e batem byte a
> byte com o download manual do portal. Download final usa `download_id` (do poll `F`) + `ppre`.

## Implementação neste projeto

- `browser/LeveSession.ts` — login via Playwright (retorna idSessao + cookies + csrf).
- `services/HttpClient.ts` — cookie jar + retry; consome a sessão do browser.
- `services/LeveClient.ts` — listar (form1) + baixar pagamento (POST→redirect→zip) +
  baixar análise (enfileira→poll→zip). `extrairXmlDoZip` (adm-zip), `parseJson`.
- Só leitura; nunca contorna captcha.
