# Demonstrativo Hapvida / GNDI

Automação para baixar XMLs de **Produção | Demonstrativo** no [portal do prestador GNDI/Hapvida](https://portalprestador.gndi.com.br/).

Script **independente** — não altera as automações Amil, Unimed, Bradesco, etc.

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
2. Menu hambúrguer → **Produção | Demonstrativo**
3. Breadcrumb **Produção Médica** (fecha overlay)
4. Campo `#productionMonth` — mês alvo (MM/AAAA)
5. Buscar → percorrer linhas → **Demonstrativo** → **Gerar XML**
6. Sino de notificações → **(Download)** → salvar em `downloads/`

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
