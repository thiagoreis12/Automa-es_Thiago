# TOTVS Faturamento — Lotes de faturamento (XML)

Automação para o **Portal TOTVS HAT** (área "Enviar Faturamento" / "Lotes de
faturamento" — portal autorizador Caberj / Integral Saúde).

Portal: https://hat.totvs.com.br/

Roda **headless** (invisível) por padrão; se o portal bloquear, cai automaticamente
para uma **janela real minimizada** (fora da área visível). Usa o mesmo disfarce das
outras automações da família (`navigator.webdriver` mascarado +
`--disable-blink-features=AutomationControlled`).

## Este robô é SOMENTE LEITURA

- **Nunca clica em "Enviar XML"** (botão que efetivamente envia o lote pra operadora).
- **Nunca clica em "Excluir Lote"**.
- Só clica no ícone de download de cada linha e nos controles de navegação (menu,
  busca, "Carregar mais resultados").

## O que baixa

Os **XMLs TISS** (`ENVIO_LOTE_GUIAS`) de cada lote de faturamento já protocolado, um
arquivo por lote. Não existe outro formato disponível nessa tela (só XML).

## Sobre a instabilidade do filtro por período — leia antes de mexer

O portal tem uma caixa de busca rápida (`MM/AAAA`, canto superior direito da tela de
lotes) que filtra a lista por período. **A API por trás desse filtro
(`/api/healthcare/hat/v1/batchesAuthorization`) é instável no próprio servidor do
TOTVS**: em teste ao vivo, a *mesma consulta exata*, repetida sem nada mudar, às vezes
devolveu os lotes certos, às vezes devolveu vazio, e às vezes ignorou o filtro e
devolveu a lista inteira sem filtrar — chegou a responder "Bad Gateway" em chamadas
diretas à API. Isso não é um bug do robô, é uma característica confirmada do backend
do TOTVS.

Por isso, para cada mês do período, o robô:
1. Digita `MM/AAAA` na caixa de busca e clica na lupa.
2. **Valida** se todas as linhas retornadas realmente têm Data Protocolo dentro do mês
   pedido.
3. Se vier vazio ou vier com linhas de outro mês (sinal de que o filtro não aplicou),
   **tenta de novo automaticamente** (até 5 vezes) antes de concluir que aquele mês não
   tem lote.

Em teste ao vivo isso foi necessário de verdade: o mês 07/2026 só veio certo na 3ª
tentativa.

## Sobre lotes sem download disponível

Lotes com status **"Em Análise"** (e o tipo **"Recurso de Glosa"**, visto em teste) não
têm XML pronto pra baixar ainda — o clique no ícone não gera arquivo. O robô detecta e
registra isso como uma falha esperada no log/relatório final; não é erro do robô, é o
próprio lote ainda não ter o XML disponível. Rodar de novo mais tarde (quando o status
mudar) resolve.

## Configuração

O `.env` já vem preenchido com o login (CNPJ da clínica) e período `12/2025` até
`07/2026`. Ajuste `TOTVS_MES_INICIAL`/`TOTVS_MES_FINAL` (MM/AAAA) se quiser outro
período.

## Como rodar

```bat
npm install
rodar_headless.bat
```

## Fluxo automatizado

1. Login (`#Username` = CNPJ, `#Password`, botão "Entrar") — fluxo OIDC que passa por
   `/auth-callback` antes de estabilizar.
2. Se aparecer o tour "Iniciar jornada" na primeira vez, fecha automaticamente.
3. Navega até "Lotes de faturamento" clicando no link do menu lateral (navegar direto
   pela URL não funciona — a SPA redireciona pra tela padrão).
4. Usa a aba padrão **"Lotes enviados"** (a aba "Lotes não enviados / Em processamento"
   só tem lotes antigos travados, não é usada).
5. Para cada mês do período: filtra (com retry, ver acima), baixa o XML de cada lote
   ainda não baixado.

## Saída

```
downloads/
  Fibroendoscopia/
    Integral Saúde/
      Lotes de Faturamento (XML)/12-2025_lote00196627_00196627.xml
```

Pasta fixa por clínica/convênio — mesmo padrão usado nos outros robôs dessa clínica.
Nome do arquivo: `{mês-ano}_lote{sequencial}_{sequencial}.xml`. Arquivos já baixados
(mesmo prefixo mês+lote) são pulados se rodar de novo.

Logs em `log_totvs.txt`.

## Se der erro

Se algo no portal mudar, o robô salva automaticamente um **HTML + screenshot** da tela
no momento da falha em `debug/`. Manda esse arquivo (ou o texto do erro no
`log_totvs.txt`) que a gente ajusta o seletor junto.

## Teste ao vivo (2026-08-10)

Rodado contra o portal real com as credenciais de produção. Login headless funcionou de
primeira. Baixados com sucesso **9 XMLs** cobrindo os 8 meses pedidos (12/2025 a
07/2026) — tempo total da execução completa: **~3min8s**. Dois lotes (`01108740` em
12/2025 e `01138178` em 07/2026) não geraram arquivo por estarem com status "Em
Análise"/"Recurso de Glosa" sem XML pronto — comportamento esperado, documentado acima.

## Dependências

```bat
npm install
```

Usa **Puppeteer** com Chrome instalado no sistema.
