# Camperj — Demonstrativo de Conta Médica e Demonstrativo de Pagamento Médico

Automação para o **Portal Credenciado Camperj** (TopSaúde).

Portal: https://camperj.topsaude.com.br/PortalCredenciado/

Roda **headless** (invisível) por padrão; se o portal bloquear, cai automaticamente
para uma **janela real minimizada** (fora da área visível). Usa o mesmo disfarce das
outras automações da família (`navigator.webdriver` mascarado via API do HTML5 +
`--disable-blink-features=AutomationControlled`).

## O que baixa

Para cada mês configurado:
1. **Demonstrativo de Conta Médica** (TXT) — um por mês com dado disponível.
2. **Demonstrativo de Pagamento Médico** (XML) — um por data de pagamento dentro do mês.

### Ponto sensível — o portal é uma SPA, não dá pra navegar direto pela URL

As páginas de demonstrativo (`.../Demonstrativos/DemonstrativoContaMedica` e
`.../DemonstrativoPagamentoMedico`) são carregadas via **AJAX dentro da área logada**
— o link do menu (`a[data-href]`) faz um `$.ajax GET` e injeta o HTML retornado num
`<div>` da página já aberta. Isso inicializa estado da SPA (token, `localStorage`,
etc.) que a tabela/API depende.

Testado ao vivo: navegar direto com a URL completa (`page.goto`) carrega a página,
mas a tabela de meses fica **vazia** — a chamada à API nem chega a ser feita. Por
isso o robô sempre abre o menu (`#header_logo_topdown`) e clica no link de verdade,
igual um usuário faria.

Também fecha o modal de **"Comunicados"** se aparecer (`button[data-bb-handler=ok]`)
— ele pode surgir de novo ao entrar em cada seção, não só uma vez no login.

## Configuração

O `.env` já vem preenchido com o login (`401`) e período `12/2025` até `07/2026`.
Ajuste `CAMPERJ_MES_INICIAL`/`CAMPERJ_MES_FINAL` (MM/AAAA) se quiser outro período.

## Como rodar

```bat
npm install
rodar_headless.bat
```

## Fluxo automatizado

1. Login (`#usuario`, `#senha`, `#login-submit`) + fecha comunicado se aparecer.
2. **Demonstrativo de Conta Médica**: abre a seção pelo menu, expande a tabela de
   meses (`a.mes-ano-ref`, paginada por padrão — mostra tudo de uma vez), clica em
   cada mês dentro do período, espera o botão "Gerar arquivo" (`#gerarTxt`) ganhar
   um link real (é setado de forma assíncrona pelo servidor) e baixa o TXT. Depois
   clica em "Voltar" (`#voltar`), que já recarrega a tabela sozinho.
3. **Demonstrativo de Pagamento Médico**: abre a seção pelo menu, lê todas as opções
   do dropdown (`select#mesAnoRef`, vai até 2018), seleciona cada mês dentro do
   período, clica em cada data de pagamento (`a.dt-pagamento` — pode ter mais de uma
   por mês) e baixa o XML pelo botão "Gerar XML" (`#gerarXml`). Aqui o "Voltar" não
   recarrega a busca sozinho, então o robô chama `ExecutarPesquisa()` de novo.

## Saída

```
downloads/
  Fibroendoscopia/
    Camperj/
      Demonstrativo de Conta Médica/12-2025_Demonstrativo_analise_401_1_122025.txt
      Demonstrativo de Pagamento/01-2026_26-01-2026_tissDemonstrativoAnalise....xml
```

Pasta fixa por clínica/convênio/tipo — mesmo padrão usado nos outros robôs dessa
clínica (Petrobras, Assefaz, BNDES-FAPES, Caberj).

Arquivos já baixados (mesmo prefixo mês, ou mês+data no caso do Pagamento) são
pulados se rodar de novo — confirmado ao vivo.

Logs em `log_camperj.txt`.

## Se der erro

Se algo no portal mudar, o robô salva automaticamente um **HTML + screenshot** da
tela no momento da falha em `debug/`. Manda esse arquivo (ou o texto do erro no
`log_camperj.txt`) que a gente ajusta o seletor junto.

## Dependências

```bat
npm install
```

Usa **Puppeteer** com Chrome instalado no sistema.
