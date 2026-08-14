# Policlin Saúde — Demonstrativo de Análise de Contas e Demonstrativo de Pagamento

Automação para o **Portal Policlin Saúde (TISS)** — sistema GeneXus.

Portal: https://policlinsaude.com.br/tiss/

Roda **headless** (invisível) por padrão; se o portal bloquear, cai automaticamente
para uma **janela real minimizada** (fora da área visível). Usa o mesmo disfarce das
outras automações da família (`navigator.webdriver` mascarado +
`--disable-blink-features=AutomationControlled`).

## O que baixa

Para cada unidade cadastrada (`#vFORCOD` — hoje só existe "INEP INSTITUTO DE MEDICINA
DIAGNOSTICA LTDA.", mas o robô já itera por todas as opções se aparecer mais de uma):

1. **Demonstrativo de Análise de Contas** — formato ANS (PDF). A tela do portal **não
   tem filtro de data**: a grade já lista um demonstrativo por Ano/Mês, do mais recente
   até o começo do histórico (confirmado ao vivo indo até 08/2024). O robô baixa todos
   os meses dentro do período configurado e ignora o resto.
2. **Demonstrativo de Pagamento** — formato ANS (PDF). Aqui o portal exige filtrar
   mês a mês (`#vMES` + `#vANO`); pode haver mais de uma nota fiscal (NF) por mês.

Baixa só o formato ANS (ícone `money_dollar` / "Demonstrativo formato da ANS"), não o
formato "Policlin Saúde" (ícone `TextFile`) — não foi pedido.

## Configuração

`.env` já vem preenchido com login/senha e `POLICLIN_MES_INICIAL=01/2025` (período vai
até o mês atual por padrão). Ajuste `POLICLIN_MES_INICIAL`/`POLICLIN_MES_FINAL`
(MM/AAAA) se quiser outro período — isso só afeta o Demonstrativo de Pagamento e o
filtro local do Demonstrativo de Análise de Contas (a tela em si não tem filtro).

## Como rodar

```bat
npm install
rodar_headless.bat
```

## Fluxo automatizado

1. Login (`#vTSSUSUCOD`, `#vTSSUSUSEN`, botão `BTNENTRAR`) — é um evento AJAX do
   GeneXus (não navega a página); sucesso é confirmado pela URL virar `htss604.aspx`,
   falha por uma mensagem em `#gxErrorViewer` ("Usuário ou Senha inválido(a).").
   Fecha o popup de propaganda (`#gxp0_cls`) se aparecer.
2. Navega **direto pela URL** de cada tela (`htss676.aspx` = Análise de Contas,
   `htss692.aspx` = Pagamento) — não precisa passar pelo menu "Ferramentas", o portal
   aceita acesso direto a qualquer item do menu depois de logado.
3. Seleciona a unidade no `<select id="vFORCOD">`, preenche mês/ano quando aplicável e
   clica no botão de atualizar (`#IMGREFRESH`).
4. Para cada linha da grade, clica no botão "Demonstrativo formato da ANS"
   (`vVISUANS_XXXX`) — abre uma **nova aba** com o PDF no visualizador nativo do
   Chrome.
5. Paginação (`#IMGNEXT`) tratada genericamente: compara os IDs das linhas antes/depois
   do clique; se não mudou, é a última página.

### Como o download do PDF funciona (a parte mais delicada)

O link do PDF que abre na nova aba é de **uso único** — não dá pra simplesmente pegar a
URL e buscar de novo depois (retorna uma página de erro). Também não adianta clicar no
botão "Baixar" do visualizador com `elemento.click()` sintético — o visualizador nativo
do Chrome só reage a um clique de mouse "de verdade" (evento confiável via CDP).

O robô então:
1. Liga `Browser.setDownloadBehavior` (nível browser, uma vez só) apontando pra
   `downloads_temp/`.
2. Depois de clicar no botão da linha e a nova aba abrir, localiza o frame
   `chrome-extension://.../index.html` do visualizador (o PDF não é a página principal
   da aba, é um frame de extensão dentro dela) e desce pela shadow DOM até achar o
   botão certo — **atenção**: existem *dois* botões com `id="save"` no visualizador
   ("Salvar no Google Drive" e "Baixar"), só dá pra diferenciar pelo atributo
   `iron-icon="cr:file-download"`, não pelo id.
3. Clica de verdade nas coordenadas do botão (`page.mouse.click`), espera o evento
   `Browser.downloadProgress` com `state: "completed"` e move o arquivo baixado
   (nome genérico `artss408a.pdf`) pra pasta final já renomeado.

## Saída

```
downloads/
  Fibroendoscopia/
    Policlin/
      Demonstrativo de Análise de Contas/2026-07_demonstrativo.pdf
      Demonstrativo de Pagamento/07-2026_203079_01_demonstrativo.pdf
```

- **Análise de Contas**: nome = `{Ano}-{Mês}_demonstrativo.pdf` (um por mês).
- **Pagamento**: nome = `{Mês}-{Ano}_{NúmeroDoTítulo}_demonstrativo.pdf` (um por NF).

Pasta fixa por clínica/convênio/tipo — mesmo padrão usado nos outros robôs dessa
clínica. Arquivos já baixados (mesmo prefixo) são pulados se rodar de novo.

Logs em `log_policlin.txt`.

## Se der erro

Se algo no portal mudar, o robô salva automaticamente um **HTML + screenshot** da tela
(ou da aba do PDF) no momento da falha em `debug/`. Manda esse arquivo (ou o texto do
erro no `log_policlin.txt`) que a gente ajusta o seletor junto.

## Dependências

```bat
npm install
```

Usa **Puppeteer** com Chrome instalado no sistema.

## Teste ao vivo (2026-08-14)

Rodado contra o portal real com as credenciais de produção (usuário `410-inep` — note
que o "v" do exemplo original do usuário não faz parte do login real, causava
"Usuário ou Senha inválido(a)."). Login headless funcionou de primeira. Confirmado só
existe 1 unidade (INEP, código 601003). Análise de Contas tem histórico completo desde
08/2024 (1 PDF por mês, todos "P"/Prévia). Rodada completa do período 12/2025–07/2026
baixou **16 PDFs (8 Análise de Contas + 8 Pagamento)**, todos conferidos com header
`%PDF-` válido e conteúdo real (guias, valores, dados do prestador). Re-execução
confirmada idempotente (pula tudo que já foi baixado).

Um bug de travamento foi encontrado e corrigido durante o teste: um `await` sem timeout
em `page.close()`/`bringToFront()`/`mouse.click()` da aba do PDF podia travar a
automação inteira silenciosamente (sem erro, sem progresso) — corrigido envolvendo
cada uma dessas chamadas (e o download de cada linha como um todo) num timeout de
segurança.
