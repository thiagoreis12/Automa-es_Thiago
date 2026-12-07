# Pagamento Petrobras — Demonstrativo TISS

Automação para o **Portal TISS Saúde Petrobras** (Extrato > Demonstrativo TISS).

Portal: https://portaltiss.saudepetrobras.com.br/saudeweb/seguranca/login

Tenta rodar **headless** (invisível) por padrão; se o portal bloquear o modo
invisível, cai automaticamente para uma **janela real do Chrome minimizada** (fora
da área visível da tela — mesma técnica usada na Amil e na Leve Saúde). Usa o mesmo
disfarce das outras automações da família: `navigator.webdriver` mascarado via API
do HTML5 + `--disable-blink-features=AutomationControlled`.

## O que baixa

Os **dois demonstrativos em XML** (TISS):

- **Demonstrativo de Pagamento** — um XML por data de pagamento → `Demonstrativo de Pagamento/Pagamento_DD-MM-AAAA.xml`
- **Demonstrativo de Análise de Conta** — um XML por lote → `Demonstrativo de Conta/AnaliseConta_DD-MM-AAAA_lote<numero>.xml`

### Modo API (padrão desde 2026-11-04)

Com `USAR_API=true` (padrão) o robô só faz o login pela tela e depois baixa tudo
pelas rotas internas do portal (as mesmas que os botões usam), sem clicar:

1. `buscarDemonstrativo.htm` (periodo) → lista de pagamentos
2. `detalharDemonstrativo.htm` → lotes de cada pagamento
3. `downloadXMLDemonstrativoPagamento.htm` → XML do pagamento
4. `downloadXMLDemonstrativoAnaliseConta.htm` (numeroProtocolo=`<lote>L`) → XML da análise do lote

Filtra pela **data de pagamento** entre `PETROBRAS_DATA_INICIAL` e `PETROBRAS_DATA_FINAL`
(vazia = até hoje). `USAR_API=false` volta ao fluxo antigo por cliques.

### Outras clínicas (ex.: Cotrel)

Cada clínica tem seu arquivo de login: `.env` (Gastro imagem) e `.env.cotrel` (Cotrel).
Rode `rodar_cotrel.bat`, ou `set PETROBRAS_ENV_FILE=.env.cotrel` antes de `npm start`.
Para uma nova clínica, copie `.env.cotrel` para `.env.<clinica>` e troque login, senha e `CLINICA_PASTA`.

## Como funciona o período

O portal **não tem filtro de data livre** — só um `<select>` com opções fixas de
"últimos N dias" (30, 60, 90 ... até 720). Configure `PETROBRAS_DATA_INICIAL` no
`.env` (a partir de quando você quer os demonstrativos) e o robô calcula quantos
dias isso representa e escolhe a **opção mais próxima que cobre essa data**
(arredondando pra cima — pode vir alguns dias a mais, nunca a menos). Se não
configurar nada, usa o máximo do portal (720 dias, ~2 anos).

Como é sempre "últimos N dias a partir de hoje", rodar em dias diferentes desloca
um pouco a janela — normal e esperado nesse portal.

## Configuração

```bat
copy .env.example .env
```

O `.env` já vem preenchido com o login (`31825425000163`) — só ajuste
`PETROBRAS_DATA_INICIAL` se quiser um período diferente do padrão.

## Como rodar

```bat
npm install
rodar_headless.bat
```

Ou direto: `npm start`

## Fluxo automatizado

1. Login (`#username`, `#password`, botão "Entrar")
2. Aceita o banner de cookies se aparecer
3. **Extrato** → **Demonstrativo TISS**
4. Seleciona o período (dias) e clica em **Consultar**
5. Para cada demonstrativo da lista:
   - Clica na lupa ("Detalhar Demonstrativo")
   - Para cada lote: abre o número, baixa **XML Análise de Conta**, fecha o modal
   - Por último: **XML Demonstrativo de Pagamento**
   - Valida cada XML (tamanho mínimo + tags TISS); até **3 tentativas** se vier vazio/corrompido
   - Remove sobras **0 bytes** que o Chrome às vezes deixa na pasta
   - Volta pelo **histórico do navegador** (não pelo link "Voltar" da página — esse
     reseta pro formulário de busca). Assim a lista já carregada continua disponível
     pro próximo item, sem precisar refazer a busca inteira a cada download.
   - Se por algum motivo o histórico não recuperar a lista, o robô refaz a busca do
     período automaticamente e continua de onde parou.

## Saída

```
downloads/
  Fibroendoscopia/
    Petrobras/
      Demonstrativo de Pagamento/
        ultimos_240dias_01_nomedoarquivo.xml
        ultimos_240dias_02_nomedoarquivo.xml
```

Pasta fixa por clínica/convênio/tipo — mesmo padrão usado nos outros robôs dessa
clínica (Assefaz, BNDES-FAPES, Caberj).

Arquivos já baixados (mesmo prefixo período+índice) são pulados se rodar de novo.

Logs em `log_petrobras.txt`.

## Se der erro

Roda invisível (ou minimizado), então se algo no portal mudar, o robô salva
automaticamente um **HTML + screenshot** da tela no momento da falha em `debug/`.
Manda esse arquivo (ou o texto do erro no `log_petrobras.txt`) que a gente ajusta o
seletor junto.

## Dependências

```bat
npm install
```

Usa **Puppeteer** com Chrome instalado no sistema.
