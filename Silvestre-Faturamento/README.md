# Silvestre Faturamento — Lotes de faturamento (XML)

Automação para o **portal prestador** da [Silvestre Saúde](https://silvestresaude.com.br/):
menu **Acessar Portal → Área do Prestador**, consulta de XML tipo **LOTE GUIAS (FATURAMENTO)**.

Roda **headless** (segundo plano) por padrão. Use `SILVESTRE_HEADLESS=false` ou `npm run dev` para ver a janela (debug).

## Configuração

```powershell
cd Silvestre-Faturamento
copy .env.example .env
# Edite SILVESTRE_LOGIN, SILVESTRE_SENHA e período (MM/YYYY)
npm install
npx playwright install chromium
```

## Executar

```powershell
npm start
# ou
rodar_headless.bat
```

## Saída

```
downloads/{CLINICA}/Silvestre Saúde/Lotes de Faturamento (XML)/
```

## Portal descoberto

Após login via [silvestresaude.com.br](https://silvestresaude.com.br/), o portal TISS prestador abre em:

```
http://mvsaudeweb.silvestresaude.com.br:8006/mvsaudeweb/#/prestador/envios
```

Para pular o site institucional, configure no `.env`:

```
SILVESTRE_PORTAL_URL=http://mvsaudeweb.silvestresaude.com.br:8006/mvsaudeweb
```

## Teste (julho/2026)

No `.env.example` já vem `SILVESTRE_MES_INICIAL=07/2026` e `SILVESTRE_MES_FINAL=07/2026`.
