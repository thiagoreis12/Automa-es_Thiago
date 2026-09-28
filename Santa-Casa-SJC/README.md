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

### Santa Casa de Cruzeiro — todos os repasses + relatório

```bat
npm run repasses:cruzeiro
```

Baixa mês a mês **todas as linhas** do Extrato (uma linha = um repasse: NF ou
"REC" de glosa) e gera `logs/repasses-cruzeiro.md` + `.json` com contagem por mês
e a lista linha a linha. O `npm run dev` faz o mesmo download, só não gera o
relatório.

## Downloads

```
downloads/
  Santa Casa de Cruzeiro/
    cruzeiro/
      pag_prestador_07-2025_01_rep98506_8977_17-07-2025.pdf
      ...
```

Nome do arquivo: `pag_prestador_<competência>_<ordem no grid>_rep<Cd. Repasse>_<NF>_<Dt Pagamento>.pdf`.
Baixa **tudo** — não pula relatório pequeno nem repasse repetido (mesma NF em
parcelas gera 1 arquivo por parcela).

## Fluxo automatizado

1. Login (`#usuario`, `#senha`, botão `#botao-login`)
2. Fecha lembretes (`.ui-icon-closethick`) / seleciona unidade no cabeçalho
3. Menu **Extrato de Pagamento**
4. Datas início/fim via datepicker — **uma janela por mês-calendário**
   (o filtro é por competência; janelas de 90 dias traziam a mesma competência 2×)
5. **Pesquisar** (`a.btn` → `javascript:fConsultar()`)
6. Para **cada linha** do grid: `select#ext-relatorios-N` → value `7`
   (**Rel. Pag. Prestador**) → baixa o PDF que abre em nova aba (`ServletRelatorios`)
