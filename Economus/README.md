# Automação Economus — Demonstrativo de Pagamento e Análise de Conta

Automação em Node.js + Playwright que faz login no **Portal Conecta Saúde** (portal Benner
usado pela Santa Casa de Misericórdia de Cruzeiro para os convênios ASSEFAZ, Economus e
SERPRO) e baixa automaticamente, em XML:

- **Demonstrativo de Pagamento** (por competência, mês a mês)
- **Demonstrativo de Análise de Conta** (por número de protocolo)

Roda em **segundo plano** dentro de uma [Worker Thread](https://nodejs.org/api/worker_threads.html)
do Node.js — `src/index.js` só sobe a worker e fica livre, sem travar esperando o navegador.

## O encadeamento Pagamento → Análise de Conta

O número de protocolo exigido para baixar o Demonstrativo de Análise de Conta só existe
**dentro do XML do Demonstrativo de Pagamento** — não tem como pedir a Análise de Conta sem
antes ter baixado o Pagamento daquele mês/operadora. Por isso a automação sempre roda nessa
ordem:

1. **Pagamento**: para cada operadora encontrada no dropdown (hoje: ASSEFAZ, Economus,
   SERPRO) e cada competência configurada, seleciona a operadora, abre a aba "Por
   Competência", escolhe o mês no calendário e clica em "Baixar XML".
2. Depois de cada download, o XML é lido e todos os `<numeroProtocolo>` são extraídos
   (um mesmo arquivo pode ter mais de um protocolo, se houve mais de um lote pago naquele
   mês).
3. **Análise de Conta**: para cada operadora, para cada protocolo coletado no passo
   anterior, seleciona a operadora, cola o protocolo no campo e clica em "Baixar XML".

## Instalação

```bash
npm install
```

O `postinstall` já baixa o Chromium usado pelo Playwright.

## Configuração

As credenciais já estão preenchidas em `.env` (copiado de `.env.example`). Antes de rodar,
**ajuste o período**:

```
START_MONTH_YEAR=01/2026
END_MONTH_YEAR=08/2026
```

Isso baixa a competência de cada mês entre esses dois, para as três operadoras. Se quiser
baixar só um mês, deixe os dois iguais (ex: `06/2026` nos dois).

`WINDOW_MODE`: `headless` (padrão, sem janela) ou `visible` (abre o Chrome, útil para
depurar).

## Uso

```bash
npm run dev     # janela do Chrome visível, ideal para acompanhar/depurar
npm start        # produção: headless, via worker thread
```

## Estrutura de pastas

```
config/config.js            Credenciais, período, timeouts, caminho das pastas
src/auth/login.js            Login no portal
src/core/select2.js          Interação com o dropdown de operadora (select2 + Angular)
src/core/monthPicker.js      Interação com o calendário de competência (mês/ano)
src/core/downloadUtils.js    Clica em "Baixar XML" e trata os 3 desfechos possíveis:
                              download direto, download via nova aba, ou toast de erro
src/core/protocoloUtils.js   Extrai os números de protocolo de um XML de Pagamento já baixado
src/reports/pagamento.js     Fluxo completo do Demonstrativo de Pagamento
src/reports/analiseConta.js  Fluxo completo do Demonstrativo de Análise de Conta
src/core/orchestrator.js     Login → Pagamento → Análise de Conta, nessa ordem
src/worker.js                 Roda o orchestrator dentro da worker thread
src/index.js                  Ponto de entrada: sobe a worker thread e fica livre
```

Downloads ficam organizados por clínica, depois por operadora/convênio, depois por tipo de
demonstrativo — todos os meses juntos na mesma pasta, sem subpasta por mês:

```
downloads/
  Santa Casa de Misericórdia de Cruzeiro/
    ASSEFAZ/
      Demonstrativo de Pagamento/Pagamento_06-2026.xml
      Demonstrativo de Analise de Conta/AnaliseConta_1043510.xml
    Economus/
      Demonstrativo de Pagamento/Pagamento_06-2026.xml
      Demonstrativo de Analise de Conta/AnaliseConta_1043510.xml
    SERPRO/
      ...
```

## Retomada

Os nomes de arquivo são determinísticos (`Pagamento_MM-AAAA.xml`,
`AnaliseConta_{protocolo}.xml`), então a automação usa o próprio sistema de arquivos como
controle: se o arquivo já existe, pula o download (e, no caso do Pagamento, ainda assim relê
o XML já salvo para recolher os protocolos e alimentar a etapa de Análise de Conta). Rodar de
novo depois de uma interrupção não baixa nada duplicado.

Logs de cada execução ficam em `logs/execucao-AAAA-MM-DD.log`.

## Observações técnicas

- O dropdown de Operadora é um `select2` controlado por Angular: o `<select>` real fica
  escondido no DOM. A lista de operadoras é lida direto das `<option>` desse select (nada
  fixo no código — se a operadora entrar/sair do convênio, a automação se adapta sozinha).
- O campo de competência é um `bootstrap-datetimepicker` já configurado na visão de meses.
  A automação abre o calendário e clica no mês certo (navegando o ano com as setas `<`/`>`),
  do mesmo jeito que um usuário faria — não digita direto no campo.
- O botão "Baixar XML" dispara uma chamada assíncrona ao back-end (que por sua vez consulta a
  operadora — por isso o toast "Comunicando com a operadora..." e o timeout de download bem
  folgado, 150s). Se der certo, o site abre uma **nova aba** que dispara o download; se der
  errado, mostra um **toast de erro** na própria página, sem baixar nada.
  `src/core/downloadUtils.js` cobre os dois casos.
