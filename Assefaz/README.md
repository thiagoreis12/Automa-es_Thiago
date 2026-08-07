# Assefaz — Demonstrativo de Pagamento

Automação para o **Portal Assefaz** (GuiasTISS — Relatórios > Demonstrativo de Pagamento).

Portal: https://novowebplanassefaz.facilinformatica.com.br/GuiasTISS/

Tenta rodar **headless** (invisível) por padrão; se o portal bloquear o modo
invisível, cai automaticamente para uma **janela real do Chrome minimizada** (fora
da área visível da tela — mesma técnica usada na Amil, Leve Saúde e Petrobras). Usa
o mesmo disfarce das outras automações da família: `navigator.webdriver` mascarado
via API do HTML5 + `--disable-blink-features=AutomationControlled`.

## O que baixa

O **XML do Demonstrativo de Pagamento** de cada competência (mês/ano) configurada —
um XML por competência (é o demonstrativo inteiro do prestador naquele mês, não um
por guia).

## Configuração

```bat
copy .env.example .env
```

O `.env` já vem preenchido com o login (`31825425000163`, acesso Prestador PJ) e a
competência `11/2025` (único mês em que você confirmou ter arquivo até agora — ajuste
`ASSEFAZ_COMPETENCIA_INICIAL`/`ASSEFAZ_COMPETENCIA_FINAL` pra outros meses ou um
intervalo).

## Como rodar

```bat
npm install
rodar_headless.bat
```

Ou direto: `npm start`

## Fluxo automatizado

1. Login (Tipo de acesso = **Prestador PJ**, usuário, senha, botão "Entrar")
2. Fecha o modal de sucesso ("Continuar")
3. **Relatórios** → **Demonstrativo de Pagamento**
4. Para cada competência configurada:
   - Preenche o campo de competência (MM/AAAA) e dispara a busca
   - Se encontrar o demonstrativo daquele mês: clica em **"Ver XML"** → **"Salvar"**
     (baixa o arquivo) → **"Fechar"**

Se não houver demonstrativo pra uma competência, o robô só registra `0
encontrado(s)` e segue pra próxima — não é erro.

## Saída

```
downloads/
  Fibroendoscopia/
    Assefaz/
      Demonstrativo de Pagamento/
        11-2025_01_demonstrativo_pagamento.xml
```

Pasta fixa por clínica/convênio/tipo — mesmo padrão usado nos outros robôs dessa
clínica (Petrobras, BNDES-FAPES, Caberj).

Arquivos já baixados (mesmo prefixo competência+índice) são pulados se rodar de novo.

Logs em `log_assefaz.txt`.

## Se der erro

Roda invisível (ou minimizado), então se algo no portal mudar, o robô salva
automaticamente um **HTML + screenshot** da tela no momento da falha em `debug/`.
Manda esse arquivo (ou o texto do erro no `log_assefaz.txt`) que a gente ajusta o
seletor junto.

Um ponto sensível já resolvido durante o desenvolvimento: o botão "Pesquisar" desse
portal usa binding do Knockout.js — o clique sintético normal do Puppeteer nem
sempre disparava a busca (confirmado ao vivo). O robô já usa clique via JavaScript
direto no elemento, que funcionou de forma confiável nos testes.

## Dependências

```bat
npm install
```

Usa **Puppeteer** com Chrome instalado no sistema.
