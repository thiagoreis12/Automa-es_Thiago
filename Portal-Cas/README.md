# Portal Cas — Faturamento + Demonstrativos

Automação para o **Portal Cas** (MV Autorizador Guias / SOUL), mesma plataforma da Sagrada Família.

Baixa em **headless**, sempre em pastas separadas:

1. **Faturamento** — XML dos lotes (Liberado para Pagamento)
2. **Demonstrativo de Pagamento** — *Rel. Pag. Prestador*
3. **Demonstrativo de Analise de Conta** — *Rel. Det. Lotes*

## Configuração

Credenciais e URL já estão em `companies.local.json`. Ajuste o período em `.env`:

```env
PERIODO_INICIAL=01/01/2026
PERIODO_FINAL=31/07/2026
HEADLESS=true
STATUS_PROTOCOLO=3
```

## Uso

```bat
rodar_headless.bat
```

Julho/2026:

```bat
npm run dev -- --inicio=01/07/2026 --fim=31/07/2026
npm run dev -- --tipo=faturamento --inicio=01/07/2026 --fim=31/07/2026
npm run dev -- --tipo=extrato --inicio=01/07/2026 --fim=31/07/2026
```

Painel local: `rodar_ui.bat` → `http://localhost:3848`

## Downloads

```
downloads/
  Fibroendoscopia/
    Portal Cas/
      Faturamento/
      Demonstrativo de Pagamento/
      Demonstrativo de Analise de Conta/
```

As três pastas são criadas no início de cada execução, mesmo sem arquivo.
