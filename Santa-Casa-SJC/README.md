# Santa Casa SJC — Extrato de Pagamento (DP)

Automação para **Santa Casa SJC** (São José dos Campos) na plataforma TOTVS Autorizador.

Baixa o relatório **Rel. Pag. Prestador** do menu **Extrato de Pagamento**, por unidade (**Itapevi** e **Osasco**), em janelas de até **90 dias**.

> Desmembrado do projeto original `Santa-Casa_Sagrada-Familia_DP` (que juntava Santa Casa SJC + Sagrada Família). A lógica de captura é idêntica — só muda a URL do portal e as credenciais. Ver `../Sagrada-Familia/` para a automação da outra operadora.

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
```

3. Edite `companies.local.json` com usuário e senha da Santa Casa SJC (a URL do portal já vem preenchida).

## Uso

### Linha de comando (headless)

```bat
rodar_headless.bat
```

Ou:

```bat
npm run dev -- --company=santa-casa
npm run dev -- --inicio=01/01/2025 --fim=31/03/2025
```

### Painel com Web Worker

```bat
rodar_ui.bat
```

Abra `http://localhost:3847`, escolha o período e clique **Iniciar download em segundo plano**.

### Testar login

```bat
npm run test:login
```

## Downloads

```
downloads/
  Santa Casa SJC/
    itapevi/
    osasco/
```

## Fluxo automatizado

1. Login (`#usuario`, `#senha`)
2. Seleciona unidade (`#autorizadorLocalAtendimento`) — login novo a cada unidade
3. Menu **Extrato de Pagamento**
4. Datas início/fim via datepicker (chunks de 90 dias)
5. **Pesquisar** → select **Rel. Pag. Prestador** (value `7` no `ext-relatorios`)
6. Botão **Baixar** (`cr-icon-button#save`)
