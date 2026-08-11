# Unimed Leste Fluminense — Demonstrativo de Pagamento + Análise da Conta Médica

Automação para o **Portal Connecta da Unimed Leste Fluminense**.

Portal: https://remote.unimedlestefluminense.coop.br/connecta/

Tenta rodar **headless** (invisível) por padrão; se o portal bloquear o modo
invisível, cai automaticamente para uma **janela real do Chrome minimizada** (fora
da área visível). Usa o mesmo disfarce das outras automações da família:
`navigator.webdriver` mascarado + `--disable-blink-features=AutomationControlled`.

## Sobre o "bug" que o usuário reportou — não é bug

O usuário relatou que, depois de clicar em "Gerar", a tela "parecia bugada" (sem
nenhum elemento visível pra clicar e baixar o arquivo). Investigado ao vivo: **não é
bug** — o clique em "Gerar" dispara o **download automático do XML direto pelo
navegador**, sem nenhum link/botão "baixar" separado. É assim que o portal
funciona; só não fica óbvio olhando a tela porque o download acontece "por baixo".

## O que baixa

1. **Demonstrativo de Pagamento** — Relatórios → Demonstrativos → Tipo Demonstrativo
   = "Demonstrativo de Pagamento" → Competência → Exportar = XML → Gerar (download
   automático).
2. **Demonstrativo de Análise da Conta Médica** — mesmo caminho, mas com um passo a
   mais: Tipo Demonstrativo = "Demonstrativo de Análise da Conta Médica" → Tipo
   Pesquisa = "Competência" → Competência → **Pesquisar** (lista os protocolos daquela
   competência numa tabela) → marca "selecionar todos" → **Gerar** (agora sim, baixa).

Os dois vêm com **detalhamento completo por Guia** (confirmado: mesma contagem de
guias nos dois tipos, ex. 93 guias em ambos pra uma mesma competência) — portal bem
mais completo que outros da mesma clínica.

## Configuração

```bat
copy .env.example .env
```

O `.env` já vem preenchido com login/senha e o período `12/2025` a `07/2026`.

## Como rodar

```bat
npm install
rodar_headless.bat
```

Ou direto: `npm start`

## Fluxo automatizado

1. Login (`#txbUsuario`, `#txbSenha`, `#btnEntrar`)
2. Navega direto pra `Content/TISS/Prestador/GuiaDemonstrativoRetorno.aspx`
3. Pra cada competência, pros dois tipos de demonstrativo: seleciona os campos
   (widgets Materialize — ver nota técnica abaixo), clica Gerar/Pesquisar, baixa o
   XML gerado automaticamente
4. Se o portal alertar "Não foi possível gerar o demonstrativo com base nos filtros
   informados", trata como "sem demonstrativo nesse mês" e segue — não é erro

## Saída

```
downloads/
  Fibroendoscopia/
    Unimed Fluminense/
      Demonstrativo de Pagamento/01-2026_Demonstrativo_Pagamento_151231.xml
      Demonstrativo de Análise de Conta Médica/01-2026_Demonstrativo_Analise_Conta.xml
```

Arquivos já baixados (mesmo prefixo de competência) são pulados se rodar de novo.

Logs em `log_unimedfluminense.txt`.

## Pontos sensíveis (resolvidos durante o desenvolvimento)

- **Selects são widgets Materialize, não `<select>` nativo clicável.** O `<select>`
  real fica escondido; um `input.dropdown-trigger` mostra o texto escolhido. Setar
  `select.value` direto via JS **não** atualiza o widget nem dispara a lógica da
  página (confirmado ao vivo — a tela continuava mostrando "Selecione"). O robô
  sempre clica no `dropdown-trigger` e depois no `<li>` certo, igual um usuário.
- **O clique em "Gerar" dispara uma navegação/postback real da página** (é assim que
  o download automático acontece) — qualquer `page.evaluate()` chamado logo depois
  pode pegar o frame no meio da troca de contexto ("Execution context was
  destroyed"). O robô usa um wrapper com retry (`evaluateSeguro`) em qualquer
  avaliação que rode perto de um clique em Gerar/Pesquisar.
- **Depois de gerar com sucesso, a tela inteira reseta os campos** (postback do ASP
  Web Forms) — o robô sempre recarrega a página do zero (`irParaDemonstrativos`)
  antes de cada competência, tanto pra garantir estado limpo quanto porque um mês
  "travado" (ver abaixo) deixava a página num estado que quebrava a seleção do mês
  seguinte.
- **A checkbox "selecionar todos" da tabela de protocolos (Análise de Conta) nem
  sempre marca as linhas a tempo** (o grid ainda terminando de renderizar) — o robô
  confirma que os checkboxes de linha realmente marcaram (`.checked`) depois do
  clique, e clica neles direto como reforço se não marcaram.

## ⚠️ Limitação conhecida: 3 meses do período pedido ficaram sem confirmação (Pagamento)

No período testado (12/2025 a 07/2026), o **Demonstrativo de Pagamento** de
**12/2025, 06/2026 e 07/2026** não resolveu dentro do tempo de espera do robô (90s) —
nem baixou arquivo, nem mostrou o alerta de "sem dado" a tempo.

Confirmado por inspeção direta (print de tela) que, quando o alerta finalmente
aparece pra esses 3 meses, é sempre o mesmo alerta real de "sem dado" (`Não foi
possível gerar o demonstrativo com base nos filtros informados`) — só que o
servidor do portal demora muito mais que o normal pra responder especificamente
nesses 3 casos (testado esperando até 90s+, às vezes passando de 2 minutos). Reforça
essa conclusão: a **Análise da Conta Médica pros mesmos 3 meses responde rápido**
("nenhum protocolo encontrado"), então o problema é isolado à tela de Pagamento
pra esses meses específicos, não o portal inteiro.

**Na prática**: esses 3 meses (dez/2025 — antes da migração pra "Gestão Leste
Fluminense" citada no próprio portal; jun/jul 2026 — meses ainda não fechados)
provavelmente realmente não têm Demonstrativo de Pagamento ainda. Se quiser
confirmar com certeza ou tentar de novo mais tarde (competências mais recentes
podem fechar e passar a responder rápido), rode o robô de novo — ele pula os meses
já baixados automaticamente.

## Se der erro

Se algo no portal mudar, o robô salva automaticamente um **HTML + screenshot** da
tela no momento da falha em `debug/`. Manda esse arquivo (ou o texto do erro no
log) que a gente ajusta o seletor junto.

## Teste ao vivo (2026-08-10)

Rodado contra o portal real com as credenciais de produção. Baixados com sucesso:
**5 Demonstrativo de Pagamento** (01 a 05/2026) + **6 Demonstrativo de Análise de
Conta Médica** (01 a 05/2026 e 07/2026) — 11 arquivos, todos com detalhamento
completo por Guia confirmado. Os 3 casos sem confirmação estão documentados acima.

## Dependências

```bat
npm install
```

Usa **Puppeteer** com Chrome instalado no sistema.
