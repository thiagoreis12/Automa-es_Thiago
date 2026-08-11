# Demonstrativo Unimed Ourinhos

Automação para **Santa Casa de Ourinhos** (credenciado) no portal [UnimedNet](https://www.unimedourinhos.com.br/unimednet).

> **Portal correto:** `www.unimedourinhos.com.br` → menu **Credenciados** → UnimedNet  
> **Não usar** SGUCARD/cmagnet (`sgusuite.com.br`) — credenciais da Santa Casa não funcionam lá.

## Credenciais (Santa Casa de Ourinhos)

| Campo | Valor |
|-------|-------|
| Login | `53412144000111` |
| Senha | `pOHVhyEI` |
| URL | `https://www.unimedourinhos.com.br/unimednet` |

## O que baixa

| Tipo | Tela no portal |
|------|----------------|
| `pagamento` | Produção Resumida (HTML) |
| `analise` | Produção Detalhada (XMLs por linha) |

## Arquivos

| Arquivo | Função |
|---------|--------|
| `config.js` | Credenciais, meses, tipos (pagamento/análise), pasta de saída |
| `baixarDemonstrativoUnimed.js` | Script principal |
| `verificarDownloads.js` | Conta arquivos por mês e tipo |
| `rodar_headless.bat` | Execução em segundo plano |
| `rodar_visivel.bat` | Execução com janela visível |
| `login_visivel.bat` | Login manual + salva `session_unimed.json` |
| `listar_menus.bat` | Lista submenus do portal (debug) |

**Na raiz do repositório:** `rodar_santa_casa_unimed.bat`

## Fluxo

1. Login em `#login` + `#passwordTemp` (SGU copia para `#password` no submit do form `#Login`)
2. Leitura dos menus `jsonModulosSubmenu`
3. Abre telas de demonstrativo (popup ou mesma aba)
4. Filtra competência (MM/YYYY), baixa XMLs
5. Renomeia em `downloads/` com prefixo `MM_YYYY_PAG_` ou `MM_YYYY_ANA_`

## Saída

```
downloads/
  06_2026_PAG_01_arquivo.xml
  06_2026_ANA_01_arquivo.xml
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

**Login manual (salva sessão):**

```bat
login_visivel.bat
```

**Listar menus do portal:**

```bat
listar_menus.bat
```

**Um mês específico (PowerShell):**

```powershell
$env:UNIMED_MESES_ALVO="06/2026"
$env:UNIMED_HEADLESS="false"
node baixarDemonstrativoUnimed.js
```

**Só pagamento ou só análise:**

```powershell
$env:UNIMED_TIPOS="pagamento"
node baixarDemonstrativoUnimed.js
```

## Configuração

Edite `config.js` ou use variáveis de ambiente:

| Variável | Descrição |
|----------|-----------|
| `UNIMED_USUARIO` | Login do portal |
| `UNIMED_SENHA` | Senha |
| `UNIMED_MESES_ALVO` | Meses separados por vírgula |
| `UNIMED_TIPOS` | `pagamento`, `analise` ou ambos |
| `UNIMED_PASTA_SAIDA` | Pasta de destino (default: `./downloads`) |
| `UNIMED_HEADLESS` | `true` ou `false` |
| `UNIMED_MENU_URL_PAGAMENTO` | Override URL do submenu pagamento |
| `UNIMED_MENU_URL_ANALISE` | Override URL do submenu análise |

## Dependências

```bat
npm install
```

Usa **Puppeteer** com Chrome instalado no sistema.
