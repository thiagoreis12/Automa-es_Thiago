# Melhorias — Recebimento Leve Saude

- 2026-07-18: bot criado (código completo, 31 testes verdes). Baixa por periodo/acesso/
  congenere os XML de Demonstrativo de Pagamento + Analise de Contas do portal Solus.
  Excel por congenere.
- 2026-07-18 (mapeamento ao vivo): fluxo real capturado e implementado (ver
  docs/PORTAL-LEVE.md):
  - **Login via browser** (Playwright): o portal usa AES (crypto.subtle) + base64 +
    **reCAPTCHA v3** no login — não replicável em HTTP. Consequência honesta: login
    NÃO é 100% headless garantido (reCAPTCHA pode barrar headless → reabre em janela).
  - **Dados em HTTP puro** (idSessao+cookie+csrf): listagem (form1, tipoPesquisa=V).
  - **Pagamento**: POST (ppre + SubForm=S) → segue window.location → baixa ZIP → extrai XML.
  - **Análise de Contas**: **assíncrona (fila)** — enfileira (selected_ppre) → poll
    (status I/F/E) → baixa ZIP → extrai XML. Prazo variável (pode demorar).
- 2026-07-18 (VALIDADO e2e): rodado ao vivo em 2 prestadores (pb=3 pagamentos, barra=1).
  Baixou os 2 XML de cada (DEMONSTRATIVO_PAGAMENTO + DEMONSTRATIVO_ANALISE_CONTA, TISS
  v4.02.00 reais). Correções no e2e: listagem exige `enviar=Listar`+`SubForm=S` (não `1`)
  e o filtro por congênere retorna vazio → lista "Todas" e organiza por acesso; análise
  baixa com `download_id` (do poll status F) + `ppre`. Login browser+reCAPTCHA OK (janela).
  Retry absorveu erro de conexão transitório.
- 2026-07-18: saída por subpasta com o NAME do prestador (convenção dos bots). Excel
  REMOVIDO (dep xlsx fora) — as colunas da tabela do portal ficam em linha separada da do
  ppre e não são confiáveis; a entrega são os XML TISS (pagamento + análise).
- 2026-07-18 (BUG corrigido): o ZIP da Análise de Contas contém VÁRIOS XML (1 por lote/
  conta — ex.: barra/junho = 6) e o extrator pegava só o primeiro (perdia 5 de 6). Agora
  extrai TODOS, com os nomes originais do ZIP (sem renomear). Validado byte a byte contra o
  download manual do portal. Subpasta por ppre evita colisão de nome entre pagamentos.
- 2026-07-18: resiliência — try/catch por pagamento (uma falha de download não derruba o
  resto do acesso) + relatório `relatorio-falhas.csv` (acesso;ppre;tipo;motivo) com os ppre
  que não baixaram, para conferência manual no portal.
