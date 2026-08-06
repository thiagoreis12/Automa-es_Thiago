# Feegow — Guias por Lote

Automação **separada** do `Feegow_Faturamento`.

| Projeto | O que baixa |
|---------|-------------|
| `Feegow_Faturamento` | XML do lote TISS |
| **`Feegow_Guias_Lote`** | Arquivo das **guias do lote** (`X guia(s) do lote`) |

## Fluxo

1. Login Feegow  
2. **Administrar Lotes** (`?P=tisslotes&Pers=1`)  
3. Tipo de guias = **Todos**  
4. Convênio (Select2)  
5. Mês + Ano → **Buscar**  
6. Em cada lote: `angle-down` → **X guia(s) do lote** → salva o arquivo  

## Pastas

```
downloads/
  INEP - Bradesco Saúde SA/
    Lote_3689/
      <arquivo baixado>.pdf   (ou .zip / outra extensão)
    Lote_...
  INEP - Mediservice/
    Lote_...
```

## Setup

1. Copie `.env.example` → `.env` com `FEEGOW_EMAIL` / `FEEGOW_PASSWORD`  
   (se não houver `.env` local, o bot tenta ler o do `Feegow_Faturamento` irmão)  
2. Ajuste `config.local.json` (clínica, convênios, período)  
3. Rode:

```bat
rodar_headless.bat
```

ou com janela visível:

```bat
rodar_visivel.bat
```

## Formato do arquivo

No clique em **X guia(s) do lote**, o Feegow abre um modal com iframe `GuiaConsultaPrint.asp` (HTML de impressão).  
A automação gera **PDF** a partir dessa página (é o equivalente a “imprimir/salvar” as guias do lote).
