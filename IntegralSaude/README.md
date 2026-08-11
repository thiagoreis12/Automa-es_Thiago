# Integral Saúde — Demonstrativo de Pagamento e Análise de Conta Médica

Automação para o **Portal Integral Saúde** (área Credenciado).

Portal: https://www.integralsaude.com.br/seucanal/credenciado/

Roda **headless** (invisível) por padrão; se o portal bloquear, cai automaticamente
para uma **janela real minimizada** (fora da área visível). Usa o mesmo disfarce das
outras automações da família (`navigator.webdriver` mascarado via API do HTML5 +
`--disable-blink-features=AutomationControlled`).

## O que baixa

Para cada mês configurado:
1. **Demonstrativo de Pagamento** (PDF)
2. **Demonstrativo de Análise de Conta Médica** (PDF)

Não existe opção de XML nesse portal (confirmado por inspeção direta das páginas de
demonstrativo) — por isso o robô baixa em PDF, gerado a partir da própria página do
demonstrativo.

### Sobre o período — como conseguimos ir além do que a tela mostra

O `<select>` de mês no site só lista os **últimos 2 meses**. Só que o servidor
aceita **qualquer mês direto pela URL** (parâmetro `panomes=AAAAMM`) — confirmado ao
vivo indo até janeiro/2023 sem estar na lista do dropdown. Por isso o robô não usa o
dropdown nem o botão "Imprimir": ele monta a URL de cada mês diretamente (a mesma que
a função `ChamaDemonst()` do site abriria numa aba nova) e navega para lá.

Também não clica no link "Imprimir página" (que chama `window.print()` — o **diálogo
nativo de impressão do Chrome**, não automatizável de forma confiável). Em vez disso,
o robô gera o PDF da página já carregada direto com a função de PDF do Puppeteer
(mesma técnica usada no Caberj) — resultado idêntico, sem depender de diálogo nenhum.

## Configuração

O `.env` já vem preenchido com o login (`22411`) e período `12/2025` até o mês atual.
Ajuste `INTEGRALSAUDE_MES_INICIAL`/`INTEGRALSAUDE_MES_FINAL` (MM/AAAA) se quiser outro
período.

## Como rodar

```bat
npm install
rodar_headless.bat
```

## Fluxo automatizado

1. Login (`#IdCredenciado`, `#senha`, `#BtnEntrar`) — direto em
   `/seucanal/credenciado/` (equivalente a fechar a propaganda da home, abrir o drop
   "Seu Canal" e clicar em "Credenciado")
2. Fecha o banner/slider de calendário e propagandas (`img[src*="botaofechar"]`) se
   aparecerem
3. Para cada mês × cada tipo de demonstrativo:
   - Navega direto pra `.../DemonstrativoPagamento/DemonstPgto.asp?panomes=AAAAMM&IdCredenciado=022411`
     (ou `.../DemonstrativoPagamentoAnalitico/DemonstAnContaMed.asp` pra Análise de
     Conta)
   - Se o mês não tiver demonstrativo (Pagamento volta só com o título; Análise de
     Conta às vezes dá erro 500 "Servidor em manutenção" pra mês sem fechamento) —
     pula sem erro
   - Se tiver dado real, gera o PDF da página

## Saída

```
downloads/
  Fibroendoscopia/
    Integral Saúde/
      Demonstrativo de Pagamento/12-2025_demonstrativo.pdf
      Demonstrativo de Conta Médica/12-2025_demonstrativo.pdf
```

Pasta fixa por clínica/convênio/tipo — mesmo padrão usado nos outros robôs dessa
clínica (Petrobras, Assefaz, BNDES-FAPES, Caberj, Camperj). Não separa por mês, tudo
junto dentro da pasta do tipo.

Arquivos já baixados (mesmo prefixo mês+tipo) são pulados se rodar de novo.

Logs em `log_integralsaude.txt`.

## Se der erro

Se algo no portal mudar, o robô salva automaticamente um **HTML + screenshot** da
tela no momento da falha em `debug/`. Manda esse arquivo (ou o texto do erro no
`log_integralsaude.txt`) que a gente ajusta o seletor junto.

## Dependências

```bat
npm install
```

Usa **Puppeteer** com Chrome instalado no sistema.

## Teste ao vivo (2026-08-10)

Rodado contra o portal real com as credenciais de produção. Login headless funcionou
de primeira (sem precisar do fallback minimizado). Baixados com sucesso os 8 meses
solicitados (12/2025 a 07/2026) nos dois tipos de demonstrativo — 16 arquivos no
total, todos com dado real conferido (valores, número do demonstrativo, dados do
prestador). O mês seguinte (08/2026, ainda sem fechamento) foi detectado corretamente
como "sem demonstrativo" e pulado sem erro.
