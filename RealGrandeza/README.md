# Real Grandeza — Demonstrativo de Pagamento + Análise de Contas

Automação para o **Portal Real Grandeza** (GuiasTISS — Fácil Informática WebPlan).

Portal: https://novowebplanfrg.facilinformatica.com.br/GuiasTISS/

Esse robô é um de **três "irmãos" idênticos** que rodam no mesmo tipo de portal
(Fácil Informática WebPlan), cada um em sua própria pasta com seu próprio login —
veja também `../Assefaz` e `../Unafisco`. O script principal
(`baixarDemonstrativo.js`) é **o mesmo arquivo, byte a byte**, nos três; só o
`config.js` muda (usuário, senha, URL e tipo de acesso). Se for corrigir um bug ou
ajustar um seletor, replique a mudança nos três.

Tenta rodar **headless** (invisível) por padrão; se o portal bloquear o modo
invisível, cai automaticamente para uma **janela real do Chrome minimizada** (fora
da área visível da tela). Usa o mesmo disfarce das outras automações da família:
`navigator.webdriver` mascarado + `--disable-blink-features=AutomationControlled`.

## O que baixa (somente XML)

Desde 2026-11-03 a Real Grandeza roda em **modo API** (`USAR_API=true`, padrão no
`config.js`): depois do login, o robô chama direto as rotas internas que as telas do
portal usam — sem clicar em telas/modais. Só XML; PDF/CSV não servem na plataforma.

1. **Demonstrativo de Pagamento** — um XML por competência:
   `DemonstrativoPagamento/Pesquisar` → `DownloadXmlPagamento?id=<guid>`.
   Arquivo: `MM-AAAA_demonstrativo_pagamento.xml`.
2. **Demonstrativo de Análise de Conta** — um XML por fatura/protocolo do período:
   `Relatorios/GetFaturasServicosByEntidade` → `GetProcolosFatura` →
   `DownloadXmlServico` (zip, o robô extrai o XML).
   Arquivo: `MM-AAAA_fatura<cod>_protocolo<prot>_analise_conta.xml`.

O XML de Análise de Conta **tem** o detalhamento por guia, procedimento, valor
liberado e glosa (conferido em 2026-11-03). O antigo aviso `AVISO_SEM_GUIAS.txt` estava
errado; o modo API apaga esse arquivo se ele existir.

`USAR_API=false` no `.env` volta ao fluxo antigo por telas (descrito abaixo). Assefaz e
Unafisco ainda usam o fluxo por telas (o config deles não tem `USAR_API`).

## Configuração

```bat
copy .env.example .env
```

O `.env` já vem preenchido com login/senha e o período `12/2025` a `07/2026`
(ajuste `COMPETENCIA_INICIAL`/`COMPETENCIA_FINAL` se quiser outro intervalo).

## Como rodar

```bat
npm install
rodar_headless.bat
```

Ou direto: `npm start`

## Fluxo automatizado

1. Login (Tipo de acesso = **Prestador PJ**, usuário, senha, botão "Entrar")
2. Fecha o modal de sucesso ("Ignorar")
3. **Demonstrativo de Pagamento**: Relatórios → Demonstrativo de Pagamento; pra cada
   competência configurada, preenche o mês e busca; pra cada resultado, "Ver XML" →
   "Salvar" → "Fechar"
4. **Demonstrativo de Análise de Contas**: Menu (ícone grid) → Faturas → item de
   relatório; preenche Competência Inicial/Final com o período inteiro; se vier
   "Nenhuma fatura encontrada", pula sem erro; senão, pra cada fatura: "Ver XML" →
   seleciona o protocolo → "Exportar Todos" → espera carregar → "Salvar" (baixa um
   `.zip`) → extrai o(s) XML de dentro → "Fechar"

Se não houver demonstrativo/fatura pra um período, o robô só registra e segue —
não é erro.

## Saída

```
downloads/
  Fibroendoscopia/
    Real Grandeza/
      Demonstrativo de Pagamento/12-2025_01_demonstrativo_pagamento.xml
      Demonstrativo de Análise de Contas/
        AVISO_SEM_GUIAS.txt
        122025-a-072026_fatura1274851_demonstrativo_servicos_1.xml
```

Arquivos já baixados (mesmo prefixo) são pulados se rodar de novo.

Logs em `log_realgrandeza.txt`.

## Se der erro

Roda invisível (ou minimizado), então se algo no portal mudar, o robô salva
automaticamente um **HTML + screenshot** da tela no momento da falha em `debug/`.
Manda esse arquivo (ou o texto do erro no log) que a gente ajusta o seletor junto.

Pontos sensíveis já resolvidos durante o desenvolvimento (compartilhados com os
robôs irmãos):

- O botão "Pesquisar" desse portal usa binding do Knockout.js — o clique sintético
  normal do Puppeteer nem sempre disparava a busca. O robô usa clique via
  JavaScript direto no elemento.
- **O CDP só aceita 1 pasta de download por vez pra página.** Quando o robô troca
  de Demonstrativo de Pagamento pra Análise de Contas, ele reconfigura
  explicitamente a pasta de download (`Page.setDownloadBehavior`).
- O download do Demonstrativo de Análise de Contas vem em `.zip` (não XML direto) —
  o robô extrai automaticamente com `adm-zip` e descarta o zip.

## Teste ao vivo (2026-08-10)

Rodado contra o portal real. Período 12/2025-07/2026: **17 arquivos** — 8
Demonstrativo de Pagamento (um por mês, todos os meses tinham dado) + 8 faturas de
Análise de Contas + o aviso. Zero falhas.

## Dependências

```bat
npm install
```

Usa **Puppeteer** com Chrome instalado no sistema, e **adm-zip** pra extrair os XML
do zip do Demonstrativo de Análise de Contas.
