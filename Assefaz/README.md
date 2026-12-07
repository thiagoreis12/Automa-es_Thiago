# Assefaz — Demonstrativo de Pagamento + Análise de Contas

> **Modo API (padrão desde 2026-11-04):** baixa só XML, os dois demonstrativos — Pagamento (`MM-AAAA_demonstrativo_pagamento.xml`) e Análise de Conta (`MM-AAAA_fatura<cod>_protocolo<prot>_analise_conta.xml`) — pelas rotas internas do portal Fácil Informática, mesmo formato da Real Grandeza (ver `../RealGrandeza/README.md`). O XML de Análise de Conta tem as guias (o antigo aviso "sem guias" não vale mais). Faturas com protocolo 0 são puladas (o portal só devolve erro). `USAR_API=false` no `.env` volta ao fluxo antigo por telas.

Automação para o **Portal Assefaz** (GuiasTISS — Fácil Informática WebPlan).

Portal: https://novowebplanassefaz.facilinformatica.com.br/GuiasTISS/

Esse robô é um de **três "irmãos" idênticos** que rodam no mesmo tipo de portal
(Fácil Informática WebPlan), cada um em sua própria pasta com seu próprio login —
veja também `../RealGrandeza` e `../Unafisco`. O script principal
(`baixarDemonstrativo.js`) é **o mesmo arquivo, byte a byte**, nos três; só o
`config.js` muda (usuário, senha, URL e tipo de acesso). Se for corrigir um bug ou
ajustar um seletor, replique a mudança nos três.

Tenta rodar **headless** (invisível) por padrão; se o portal bloquear o modo
invisível, cai automaticamente para uma **janela real do Chrome minimizada** (fora
da área visível da tela). Usa o mesmo disfarce das outras automações da família:
`navigator.webdriver` mascarado + `--disable-blink-features=AutomationControlled`.

## O que baixa

1. **Demonstrativo de Pagamento** — um XML por competência (mês/ano), via
   Relatórios > Demonstrativo de Pagamento.
2. **Demonstrativo de Análise de Contas** — um XML por fatura, via Menu > Faturas >
   item de relatório (filtra o período inteiro de uma vez, diferente do
   Demonstrativo de Pagamento que é mês a mês).

### ⚠️ Sobre o Demonstrativo de Análise de Contas: não tem Guias

Confirmado em teste ao vivo: o XML exportado desse relatório **não contém o
detalhamento por Guia** — só um cabeçalho/resumo da transação (às vezes com uma
mensagem de glosa relacionada à versão do padrão TISS, tipo "Versao do padrao TISS
deve ser igual ou superior a versao 4.01.00"). Isso é uma **limitação do próprio
portal**, testada e confirmada diretamente — não é um arquivo baixado incompleto
nem um erro do robô.

Por isso o robô cria automaticamente um arquivo `AVISO_SEM_GUIAS.txt` dentro da
pasta `Demonstrativo de Análise de Contas`, e também avisa isso no log toda vez que
processa esse tipo. Se precisar do detalhamento por Guia, use o Demonstrativo de
Pagamento.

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
    Assefaz/
      Demonstrativo de Pagamento/11-2025_01_demonstrativo_pagamento.xml
      Demonstrativo de Análise de Contas/
        AVISO_SEM_GUIAS.txt
        11-2025-a-11-2025_fatura2211423_demonstrativo_servicos_1.xml
```

Arquivos já baixados (mesmo prefixo) são pulados se rodar de novo.

Logs em `log_assefaz.txt`.

## Se der erro

Roda invisível (ou minimizado), então se algo no portal mudar, o robô salva
automaticamente um **HTML + screenshot** da tela no momento da falha em `debug/`.
Manda esse arquivo (ou o texto do erro no log) que a gente ajusta o seletor junto.

Pontos sensíveis já resolvidos durante o desenvolvimento:

- O botão "Pesquisar" desse portal usa binding do Knockout.js — o clique sintético
  normal do Puppeteer nem sempre disparava a busca. O robô usa clique via
  JavaScript direto no elemento.
- **O CDP só aceita 1 pasta de download por vez pra página.** Quando o robô troca
  de Demonstrativo de Pagamento pra Análise de Contas, ele reconfigura
  explicitamente a pasta de download (`Page.setDownloadBehavior`) — sem isso, os
  arquivos da Análise de Contas caíam na pasta do Pagamento e o robô ficava
  esperando um download que nunca aparecia no lugar certo (bug real, corrigido
  durante o desenvolvimento).
- O download do Demonstrativo de Análise de Contas vem em `.zip` (não XML direto) —
  o robô extrai automaticamente com `adm-zip` e descarta o zip.
- O texto do item de menu dentro de "Faturas" varia por portal ("Relatórios e
  Faturas" aqui e na Real Grandeza, "Relatório de Faturas" na Unafisco) — o robô
  casa por regex genérica (`/relat[oó]rio/i`), não por texto fixo.

## Teste ao vivo (2026-08-10)

Rodado contra o portal real. Período 12/2025-07/2026: **0 arquivos** — esse
convênio não tem dado de faturamento desde 11/2025 (confirmado, resultado real, não
é falha). Testado também com 11/2025 isolado: 1 Demonstrativo de Pagamento + 2
faturas de Análise de Contas, todos baixados com sucesso.

## Dependências

```bat
npm install
```

Usa **Puppeteer** com Chrome instalado no sistema, e **adm-zip** pra extrair os XML
do zip do Demonstrativo de Análise de Contas.
