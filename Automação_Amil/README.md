# Automação AMil — Demonstrativo Conta Médica e Demonstrativo de Pagamento

Automação em Node.js + Playwright que faz login no portal credenciado da AMil, acessa o
SisAmil e baixa automaticamente:

- **Demonstrativo Conta Médica - TISS 4** (arquivos XML, por operadora/mês/lote)
- **Demonstrativo de Pagamento - TISS 4** (PDF, por operadora/mês)

Roda em **segundo plano** dentro de uma [Worker Thread](https://nodejs.org/api/worker_threads.html)
do Node.js (o equivalente real de "Web Worker" fora do navegador) — o processo principal
(`src/index.js`) só sobe a worker e fica livre, sem travar esperando o navegador.

Testado de ponta a ponta em produção (login real, os dois relatórios, mês 06/2026): login,
navegação por todas as operadoras, download de todos os lotes XML e todos os PDFs de pagamento
funcionaram sem erros.

## Duas descobertas importantes feitas durante os testes

1. **O site bloqueia navegador headless.** O WAF/anti-bot do AMil retorna "Acesso Negado" para
   o Chromium headless (mesmo com `channel: 'chrome'` e `--headless=new`) e também para o
   Chromium de teste que o Playwright baixa. Só o **Chrome de verdade instalado na máquina, em
   janela não-headless**, passa. Por isso `src/core/browserSession.js` sempre usa
   `channel: 'chrome'` com `headless: false` — não há modo "100% invisível" possível aqui.
   Para não atrapalhar o uso do computador, a janela abre **minimizada** por padrão
   (`WINDOW_MODE=minimized` no `.env`); use `WINDOW_MODE=visible` (ou `npm run dev`) para
   acompanhar visualmente.
2. **O ícone "Imprimir" do Demonstrativo de Pagamento aciona o diálogo nativo de impressão do
   Chrome**, que não é controlável via Playwright. Em vez de clicar nele, a automação gera o
   PDF diretamente do conteúdo já carregado na página com `page.pdf()` (CDP), o que funciona
   mesmo em janela não-headless e evita o diálogo por completo (`src/core/downloadUtils.js`,
   função `savePageAsPdf`).

## Instalação

```bash
npm install
```

O `postinstall` já baixa o Chromium usado pelo Playwright (necessário como dependência do
Playwright, mesmo a automação usando o Chrome real instalado para navegar).

## Configuração

1. Copie `.env.example` para `.env` (já existe um `.env` preenchido com as credenciais informadas).
2. Ajuste `config/config.js` se quiser:
   - Limitar o período baixado (`dateRange.mode = 'range'` + `startMonthYear`/`endMonthYear`, formato `MM/AAAA`).
     Por padrão está em `'all'` (baixa todo o histórico disponível nos dois relatórios).
   - Rodar só um dos dois relatórios (`reports.contaMedica` / `reports.pagamento`).
   - `WINDOW_MODE` no `.env`: `minimized` (padrão, janela fora do caminho) ou `visible`.

## Uso

```bash
npm run dev     # janela do Chrome visível, ideal para acompanhar/depurar
npm start        # produção: janela minimizada, em segundo plano via worker thread
```

Com `dateRange.mode = 'all'` (padrão), o `npm start` vai baixar TODO o histórico disponível nos
dois relatórios, para todas as operadoras — pode demorar bastante na primeira execução. Ajuste
`dateRange` para um período menor se quiser testar antes.

## Estrutura de pastas

```
config/config.js          Parâmetros: período, janela, timeouts, caminhos
src/auth/login.js          Login + aceitar cookies + fechar tour + abrir SisAmil
src/navigation/menu.js     Menu > Portal Prestador > Consultas e Relatórios (idempotente)
src/reports/contaMedica.js Fluxo completo do Demonstrativo Conta Médica
src/reports/pagamento.js   Fluxo completo do Demonstrativo de Pagamento
src/core/                  Utilitários: frames, downloads, estado/resume, datas
src/selectors/             Todos os seletores CSS usados, centralizados por página
src/worker.js              Orquestra login + os dois relatórios (roda na worker thread)
src/index.js               Ponto de entrada: sobe a worker thread e fica livre
```

Downloads ficam organizados por tema e depois por operadora:

```
downloads/
  Demonstrativo_Conta_Medica/1 - AMIL/lote-5762684174.xml
  Demonstrativo_Conta_Medica/2 - DIX/...
  Demonstrativo_Pagamento/1 - AMIL/pagamento-34065228.pdf
  Demonstrativo_Pagamento/18 - SHAM/...
```

## Retomada / progresso

Cada relatório mantém um arquivo em `state/` (`contaMedica.json`, `pagamento.json`) com os
identificadores já baixados (número de lote / número de pagamento). Se a automação for
interrompida, rodar de novo pula o que já foi baixado.

Logs de cada execução ficam em `logs/execucao-AAAA-MM-DD.log`.

## Observações técnicas

- O SisAmil é um sistema ASP legado com múltiplos frames: o conteúdo (formulários, listas)
  fica num frame, mas os ícones de ação (Voltar, Gerar Arquivo .XML, Imprimir) ficam numa
  **barra de ferramentas em outro frame**. `src/core/frameUtils.js` sempre procura em todos os
  frames da página em vez de assumir um frame fixo.
- Os itens do menu (ícone hambúrguer, "Portal Prestador", "Consultas e Relatórios") são
  toggles: clicar de novo em algo já expandido de uma navegação anterior RECOLHE em vez de
  expandir. `src/navigation/menu.js` verifica se o alvo já está visível antes de clicar, e
  corrige sozinho se clicar errado.
- Em vez de clicar em "Voltar" a cada arquivo (o que reseta o dropdown de operadora no site,
  como observado no fluxo manual), a automação coleta os links de cada lote/pagamento e navega
  direto pela URL — mais robusto e evita esse bug do site.
- Navegações entre páginas usam `frameUtils.gotoWithRetry`, pois o próprio site ocasionalmente
  dispara uma navegação concorrente (ex: refresh de sessão) que colide com a nossa.
