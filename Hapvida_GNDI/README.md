# Demonstrativo Hapvida / GNDI

Automação para baixar XMLs de **Produção | Demonstrativo** no [portal do prestador GNDI/Hapvida](https://portalprestador.gndi.com.br/).

Script **independente** — não altera as automações Amil, Unimed, Bradesco, etc.

Pasta irmã: [`../Hapvida`](../Hapvida) — mesmo robô, mesmo fluxo, apontando pro portal
próprio Hapvida (`portalprestador.hapvidalabs.net`, sem GNDI). São dois convênios/
portais diferentes que usam exatamente o mesmo sistema, por isso o script principal é
idêntico nas duas pastas — só `config.js`/`.env` mudam (URL e credenciais).

## Correção 2026-08-14 (travamento + janela visível)

Vale saber caso o robô trave de novo com `Runtime.callFunctionOn timed out`: causa raiz
identificada foi a falta de tratamento de diálogos nativos (`alert`/`confirm`) — sem
isso, um diálogo inesperado trava a aba e qualquer `page.evaluate()` seguinte fica
pendurado até o timeout padrão do Puppeteer (~3min). Corrigido com
`page.on('dialog', ...)` em `criarBrowser()` (aceita automaticamente e loga a
mensagem). Também trocadas as credenciais (login `19403053000181`) e adicionado
`--window-position=-32000,-32000` no fallback de janela visível, que antes abria na
tela do usuário em vez de ficar escondida. Testado ao vivo depois da correção: 2
arquivos de julho/2026 baixados sem falha, idempotência confirmada.

## Arquivos

| Arquivo | Função |
|---------|--------|
| `config.js` | Login, meses, pasta de saída, headless |
| `baixarDemonstrativoHapvida.js` | Script principal |
| `contarProcessos.js` | Conta linhas no portal mês a mês |
| `verificarDownloads.js` | Compara downloads locais vs esperado |
| `rodar_headless.bat` | Roda em segundo plano |
| `rodar_visivel.bat` | Roda com janela visível |

## Fluxo

1. Login (`#cnpj` + `#password`)
2. Menu hambúrguer → **Produção | Demonstrativo** (`/medical-production`)
3. Breadcrumb **Produção Médica** (fecha overlay)
4. **Tela inicial:** baixa todos os XML liberados na listagem (ícone carteira na coluna **Demonstrativo**, path `M216,64H56`) — arquivos `inicial_01_…`, `inicial_02_…`, …
5. **Por mês** (`HAPVIDA_MESES_ALVO`): filtra `#productionMonth`, busca, repete só linhas com ícone na coluna Demonstrativo
6. Em cada item: abre detalhe → **Gerar XML** → sino → **(Download)** → **Voltar** (`a[href="/medical-production"]`)

## Saída

Todos os XMLs vão para uma **pasta única** `downloads/` com prefixo:

```
downloads/
  06_2026_01_DemonstrativoPagamento-....xml
  06_2026_02_DemonstrativoPagamento-....xml
```

## Como rodar

**Headless (produção):**

```bat
rodar_headless.bat
```

**Janela visível (debug):**

```bat
rodar_visivel.bat
```

**Um mês específico (PowerShell):**

```powershell
$env:HAPVIDA_MESES_ALVO="06/2026"
$env:HAPVIDA_HEADLESS="false"
node baixarDemonstrativoHapvida.js
```

**Verificar downloads:**

```bat
node verificarDownloads.js
```

## Configuração

Edite `config.js` ou use variáveis de ambiente:

| Variável | Descrição |
|----------|-----------|
| `HAPVIDA_USUARIO` | CNPJ/login |
| `HAPVIDA_SENHA` | Senha |
| `HAPVIDA_MESES_ALVO` | Meses separados por vírgula (`01/2026,02/2026`) |
| `HAPVIDA_PASTA_SAIDA` | Pasta de destino (default: `./downloads`) |
| `HAPVIDA_HEADLESS` | `true` ou `false` |

## Dependências

```bat
npm install
```

Usa **Puppeteer** com Chrome instalado no sistema (`C:\Program Files\Google\Chrome\Application\chrome.exe`).
