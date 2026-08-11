# Feegow-Faturamento

Automação para download de **XMLs de Lotes TISS** no [Feegow](https://app.feegow.com), sem alterar nada na plataforma.

## API vs Automação web

| Recurso | API Feegow (`x-access-token`) | Este bot |
|---|---|---|
| Listar convênios | Sim (`GET /insurance/list`) | Sim (opcional) |
| Buscar guias individuais | Sim | Não necessário |
| **Download XML de lote TISS** | **Não existe** | **Sim** (via sessão autenticada) |

A API oficial **não disponibiliza** o download dos arquivos `.asp` de lote. Por isso o bot faz login uma vez, salva a sessão e baixa os XMLs via HTTP autenticado (equivalente ao script `fetch` do seu amigo, porém automatizado e em segundo plano).

## Regras de segurança

- **Nunca** digita nem altera Protocolo, NFSe ou qualquer campo
- **Nunca** clica em salvar/editar/enviar
- Apenas: filtrar → buscar → ler campos → baixar XML
- Se **Protocolo** ou **NFSe** estiver vazio → baixa **versão anterior** do XML (dropdown)
- Se ambos preenchidos → baixa versão padrão (ex: 4.02.00)

## Instalação

```powershell
cd Feegow-Faturamento
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
playwright install chromium
copy .env.example .env
copy config.local.example.json config.local.json
```

## Configuração

### `.env`
```
FEEGOW_EMAIL=thiago@aleevia.com
FEEGOW_PASSWORD=sua-senha
FEEGOW_API_TOKEN=          # opcional
HEADLESS=true
```

### `config.local.json`
```json
{
  "anos": ["2025", "2026"],
  "meses": ["1", "2", "3", "4", "5", "6", "7"],
  "convenios": ["Amil", "Bradesco Saúde"],
  "clinica": { "id": "aleevia", "name": "Aleevia" }
}
```

> Os nomes em `convenios` devem ser **exatamente** como aparecem no dropdown da tela Administrar Lotes.

## Uso

```powershell
python feegow_bot.py
```

Ou dê duplo clique em `rodar_feegow_faturamento.bat` (na raiz do repositório).

## Saída

```
downloads/<Clinica>/<Convenio>/<Ano>/<Mes>/
  Amil - Lote123 - 07-2026 - 4-02-00.xml
logs/execucao_YYYYMMDD_HHMMSS.log
logs/resumo_YYYYMMDD_HHMMSS.csv
storage/session_<clinica>.json   ← sessão reutilizada nas próximas execuções
```

## Primeira execução

1. Configure `.env` e `config.local.json`
2. Rode com `HEADLESS=false` no `.env` para ver o navegador e confirmar seletores
3. Depois volte `HEADLESS=true` para rodar em segundo plano

## Token API (opcional)

Gere em **Feegow > Cadastros > API**. Usado só para validar se os nomes dos convênios existem — não substitui o download.
