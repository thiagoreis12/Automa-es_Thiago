# Plano Medico INB

Automacao para baixar **Demonstrativo de Pagamento** e **Demonstrativo de Analise de Conta** do portal [Plano Medico INB](https://planomedico.inb.gov.br/PortalServicosPro/Login).

## Instalacao

```bash
npm install
cp .env.example .env
```

Preencha `INB_USUARIO` (CNPJ) e `INB_SENHA` no `.env`.

## Uso

```bash
npm run dev          # execucao completa
npm run test:api     # testa download direto via API
npm run probe        # captura rede/HTML para debug
```

## Download via API

Os links de download estao no HTML da tabela (`DownloadFile.ashx?prms=...`). A automacao baixa direto com cookies da sessao Playwright, sem abrir popup do visualizador PDF.

Arquivos salvos em:

```
downloads/{CLINICA}/Plano_Medico_INB/
  Demonstrativo de Pagamento/
  Demonstrativo de Analise de Conta/
```

## Periodo

`PERIODO_INICIAL` e `PERIODO_FINAL` no formato `MM/YYYY` filtram competencias de pagamento. Padrao: `01/2026` em diante.

## XML

O portal nao expoe botao XML nos demonstrativos. O script tenta variantes de URL (`format=xml`, etc.); se nao houver, salva PDF.
