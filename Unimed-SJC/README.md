# Unimed SJC — Demonstrativo de Pagamento

Automação para baixar o Demonstrativo de Pagamento (CSV, Detalhado e Resumido)
no Portal do Prestador da Unimed São José dos Campos.

Portal: https://portaldoprestador.unimedsjc.coop.br/portal/home (TOTVS Fluig, login CAS)

## Instalação

```bash
npm install
cp .env.example .env   # preencha as credenciais
```

## Uso

```bash
npm start
# ou
rodar_headless.bat
```

## Fluxo

1. Login (CAS) com usuário/senha.
2. Fecha popups genéricos (treinamento, avisos) — todos usam o mesmo botão "×".
3. Abre Demonstrativo de Pagamento, seleciona cada ano do período configurado.
4. Para cada documento listado na grade, filtra pelo mês/ano (competência) e
   baixa os 3 relatórios (CSV, Detalhado, Resumido) do documento.
5. Idempotente: pula documento+tipo já baixado.

Saída: `downloads/{Clínica}/Unimed SJC/Demonstrativo de Pagamento/{CSV|Detalhado|Resumido}/`

## Observação

O portal só oferece CSV/Detalhado/Resumido para este demonstrativo — não há
opção de XML nas telas testadas (confirmado por inspeção direta).
