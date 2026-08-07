# Caberj — Demonstrativo de Pagamento e Análise de Conta Médica

Automação para o **Portal Caberj** (área Credenciado).

Portal: https://www.caberj.com.br/seucanal/credenciado/

Roda **headless** (invisível) por padrão; se o portal bloquear, cai automaticamente
para uma **janela real minimizada** (fora da área visível). Usa o mesmo disfarce das
outras automações da família (`navigator.webdriver` mascarado via API do HTML5 +
`--disable-blink-features=AutomationControlled`).

## O que baixa

Para cada mês configurado:
1. **Demonstrativo de Pagamento** (PDF)
2. **Demonstrativo de Análise de Conta Médica** (PDF)

### Sobre o período — como conseguimos ir além do que a tela mostra

O `<select>` de mês no site só lista os **últimos 2 meses**. Só que o servidor
aceita **qualquer mês direto pela URL** (parâmetro `panomes=AAAAMM`) — confirmado
ao vivo indo até dezembro/2025 sem estar na lista. Por isso o robô não usa o
dropdown: ele monta a URL de cada mês diretamente e navega para lá.

Também não clica em "Imprimir" (que abriria o **diálogo nativo de impressão do
Chrome** — não dá pra automatizar de forma confiável, o botão "Salvar" que você viu
é do próprio navegador, não da página). Em vez disso, o robô gera o PDF da página já
carregada direto com a função de PDF do Puppeteer (mesma técnica usada no bot da
Unimed) — resultado idêntico, sem depender de diálogo nenhum.

## Configuração

O `.env` já vem preenchido com o login (`22411`) e período `12/2025` até o mês
atual. Ajuste `CABERJ_MES_INICIAL`/`CABERJ_MES_FINAL` (MM/AAAA) se quiser outro
período.

## Como rodar

```bat
npm install
rodar_headless.bat
```

## Fluxo automatizado

1. Login (`#IdCredenciado`, `#senha`, `#BtnEntrar`)
2. Fecha o banner/slider de calendário se aparecer
3. Para cada mês × cada tipo de demonstrativo:
   - Navega direto pra `.../DemonstPgto.asp?panomes=AAAAMM&IdCredenciado=...` (ou
     `DemonstAnContaMed.asp` pra Análise de Conta)
   - Se o mês não tiver demonstrativo (página volta só com o título) ou o portal
     der erro 500 (comum pro mês corrente, ainda não fechado) — pula sem erro
   - Se tiver dado real, gera o PDF da página

## Saída

```
downloads/
  Fibroendoscopia/
    Caberj/
      Demonstrativo de Pagamento/12-2025_demonstrativo.pdf
      Demonstrativo de Conta/12-2025_demonstrativo.pdf
```

Pasta fixa por clínica/convênio/tipo — mesmo padrão usado nos outros robôs dessa
clínica (Petrobras, Assefaz, BNDES-FAPES).

Arquivos já baixados (mesmo prefixo mês+tipo) são pulados se rodar de novo.

Logs em `log_caberj.txt`.

## Se der erro

Se algo no portal mudar, o robô salva automaticamente um **HTML + screenshot** da
tela no momento da falha em `debug/`. Manda esse arquivo (ou o texto do erro no
`log_caberj.txt`) que a gente ajusta o seletor junto.

Ponto sensível já resolvido durante o desenvolvimento: o mês corrente (ainda sem
fechamento) às vezes faz o servidor devolver uma página de erro 500 genérica
("Servidor em manutenção") em vez do template normal — o robô já detecta esse caso e
trata como "sem demonstrativo ainda", sem salvar um PDF em branco.

## Dependências

```bat
npm install
```

Usa **Puppeteer** com Chrome instalado no sistema.
