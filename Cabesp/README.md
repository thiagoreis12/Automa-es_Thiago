# Cabesp — Demonstrativos (Analise de Conta + Pagamento)

Automação para o **Portal Cabesp** (`login.cabesp.com.br` → área de Credenciados →
Solicitação de Recurso de Glosa → Demonstrativos). Baixa sempre o **XML** (nunca o PDF),
em **headless**, em pastas separadas:

1. **Demonstrativo de Analise de Conta** — tipo `DAnContaMedica`
2. **Demonstrativo de Pagamento** — tipo `DPagamento`

## Configuração

```bash
cp companies.local.example.json companies.local.json   # preencha usuario/senha
cp .env.example .env                                     # ajuste periodo/clinica
npm install
npx playwright install chrome
```

## Uso

```bat
rodar_headless.bat
```

```bash
npm run dev -- --inicio=01/07/2026 --fim=31/07/2026
npm run dev -- --tipo=analise --inicio=01/07/2026 --fim=31/07/2026
npm run dev -- --tipo=pagamento --inicio=01/07/2026 --fim=31/07/2026
```

## Downloads

```
downloads/
  {Clinica}/
    Cabesp/
      Demonstrativo de Analise de Conta/
      Demonstrativo de Pagamento/
```

## Como funciona o download (via rede, sem popup)

1. Login no browser (sessao/cookies).
2. **POST** em `/RecursoDeGlosa/Demonstrativos` com `DataInicial`, `DataFinal`, `Tipo` e token anti-forgery.
3. O HTML da resposta ja traz os `href` de **Download Xml** (dentro do dropdown da tabela).
4. Cada XML e baixado com `page.request.get(href)` — mesma sessao, sem popup nem clique no calendario.

Implementacao: `src/services/DemonstrativosApi.ts` + `src/utils/parseDemonstrativosHtml.ts`.

O periodo pedido e fatiado **mes a mes** dentro da janela permitida (`fatiarPeriodoMensalNoPortal`), para evitar buscas zeradas quando `DataInicial` e anterior ao limite.

## Limite de data — CONFIRMADO server-side, sem contorno

O portal só retorna dados para `DataInicial` dentro de uma janela rolante de ~3 meses.
Testado ao vivo em duas camadas (2026-08-19, `npm run probe:rede`):

1. Injetar uma data antiga direto no campo (pulando o calendário) e clicar Pesquisar
   pelo browser → bloqueado pela validação client-side (jQuery Unobtrusive).
2. Repetir a requisição POST real (`/RecursoDeGlosa/Demonstrativos`, com o mesmo token
   anti-forgery, mesmos cookies de sessão) diretamente, pulando o browser inteiro —
   pedindo um intervalo **largo o bastante para incluir um período que sabemos ter
   dados reais** (`01/03/2026` a `19/08/2026`, que contém a janela `19/05–19/08` onde
   existem 2 demonstrativos confirmados). Resultado: **0 linhas**, HTTP 200, sem
   mensagem de erro visível — o servidor aceita a requisição mas zera o resultado
   assim que `DataInicial` sai da janela permitida.

**Não existe contorno por trás do HTML/rede para pegar histórico mais antigo por essa
tela.** Se for essencial pegar dados de antes disso, a única via seria pedir à Cabesp
(0800 722 2636 / Disque Credenciados) um export administrativo, ou reconsultar
mensalmente para ir acumulando o histórico à medida que a janela avança.

## Notas

- Login: `#Usuario` (CPF/CNPJ) + `#Password` + `#btnclick`.
- Depois do login, clica em "Credenciados" para entrar na área do prestador.
- Fecha modais de notificação (`button.close[data-dismiss="modal"]`) automaticamente.
- Sempre baixa o **XML** de cada protocolo (nunca o PDF), pois é o formato que a
  plataforma da clínica melhor processa.
- Seletores de paginação e do calendário (prev/next/switch) são "best effort" —
  ainda precisam de validação/ajuste numa rodada ao vivo real.
