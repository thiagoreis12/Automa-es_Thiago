# Sagrada Família — Extrato de Pagamento + Faturamento

Automação para **Sagrada Família** (unidades **Osasco** e **Itapevi**) na plataforma TOTVS Autorizador.

Baixa em **headless**:

1. **Extrato de Pagamento** — relatório **Rel. Pag. Prestador**, por unidade, em janelas de até **90 dias**
2. **Faturamento** — XML dos lotes (Liberado para Pagamento), em janelas **mensais**

> Desmembrado do projeto original `Santa-Casa_Sagrada-Familia_DP` (que juntava Santa Casa SJC + Sagrada Família). Ver `../Santa-Casa-SJC/` para a automação da outra operadora.

## Arquitetura

| Camada | Função |
|--------|--------|
| **Playwright headless** | Automação real do portal (login, filtros, download) — não abre janela na sua tela |
| **Painel HTML + Web Worker** | Monta a fila de tarefas em thread separada; a interface continua responsiva |
| **Node (`npm run dev`)** | Executa os downloads em segundo plano |

> O Web Worker **não** acessa o portal (limitação do browser). Ele só organiza períodos/unidades; o Playwright faz o trabalho pesado headless.

## Configuração

1. Copie os exemplos:

```bat
copy .env.example .env
copy companies.local.example.json companies.local.json
```

2. Edite `.env`:

```env
PERIODO_INICIAL=01/01/2025
PERIODO_FINAL=31/07/2026
HEADLESS=true
STATUS_PROTOCOLO=3
```

3. Edite `companies.local.json` com usuário e senha de cada unidade (a URL do portal já vem preenchida).

## Uso

### Linha de comando (headless)

```bat
rodar_headless.bat
```

Ou uma unidade / tipo:

```bat
npm run dev -- --company=sagrada-familia-osasco
npm run dev -- --company=sagrada-familia-itapevi
npm run dev -- --tipo=faturamento --inicio=01/07/2026 --fim=31/07/2026
npm run dev -- --tipo=extrato --inicio=01/01/2025 --fim=31/03/2025
```

`--tipo` aceita `all` (padrão), `extrato` ou `faturamento`.

### Painel com Web Worker

```bat
rodar_ui.bat
```

Abra `http://localhost:3847`, escolha unidade, tipo e período e clique **Iniciar download em segundo plano**.

### Testar logins

```bat
npm run test:login
```

## Downloads

```
downloads/
  Sagrada Familia Osasco/
    osasco/
      pag_prestador_....pdf
      Faturamento/
        lote_....xml
  Sagrada Familia Itapevi/
    itapevi/
      pag_prestador_....pdf
      Faturamento/
        lote_....xml
```

## Fluxo automatizado

1. Login (`#usuario`, `#senha`)
2. Seleciona unidade (`#autorizadorLocalAtendimento`) — login novo a cada unidade
3. **Extrato** (se `--tipo=all` ou `extrato`): menu Extrato de Pagamento → datas (chunks de 90 dias) → Rel. Pag. Prestador
4. **Faturamento** (se `--tipo=all` ou `faturamento`): Lotes de Faturamento → status Liberado para Pagamento → download XML por mês

## Status

**Osasco e Itapevi**: ambas validadas no extrato — download confirmado nas duas (ex.: `npm run dev -- --company=sagrada-familia-osasco --inicio=01/01/2026 --fim=31/01/2026` e o mesmo trocando para `sagrada-familia-itapevi`). Autorizador selecionado automaticamente: `FATURAMENTO - DIMEG OSASCO` (Osasco) e `FATURAMENTO - DIMEG` (Itapevi).
