# Funcesp / Vivest Bot

Bot de automacao para download de **Demonstrativo de Pagamento** no portal [Fácil Informática / FUNCESP Vivest](https://autorizacaofuncesp.facilinformatica.com.br/GuiasTISS/Logon).

## Instalacao

```bash
cd Funcesp-Vivest
npm install
npx playwright install chromium
cp .env.example .env
cp companies.local.example.json companies.local.json
```

## Credenciais (`companies.local.json`)

```json
[
  {
    "id": "santa-casa",
    "name": "Santa Casa Ourinhos",
    "login": "53412144000111",
    "password": "SENHA"
  }
]
```

## Uso

```bash
# Desenvolvimento (browser visivel)
npm run dev -- --company=santa-casa

# Ou use o .bat na raiz do projeto
rodar_santa_casa_funcesp_vivest.bat
```

## Conferir meses no portal

```bash
npm run verify
```

## Periodo

Configure no `.env`:

```
DATE_MODE=custom
DATE_INITIAL=01/01/2025
DATE_FINAL=31/07/2026
```

## Saida

```
downloads/Pagamento/{Empresa}/pagamento_MM-YYYY.xml
```

## Fluxo

1. Login (`#login-entry`, `#password-entry`, `#BtnEntrar`)
2. Menu Relatorios → Demonstrativo de Pagamento
3. Para cada competencia: calendario → Pesquisar → Ver XML → Salvar → Fechar

## Observacoes

- Se aparecer **verificacao em duas etapas**, o bot aguarda ate 3 minutos para conclusao manual.
- Seleciona automaticamente **Prestador PJ** quando o campo de tipo de acesso existir.
