# Renomeia pastas para o padrao Convenio-Tipo (ex.: Bradesco-Recebimento).
# Uso: powershell -File scripts/rename-folders.ps1

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root

$renames = [ordered]@{
    'Recebimento-Bradesco'    = 'Bradesco-Recebimento'
    'Recebimento-Cassi'       = 'Cassi-Recebimento'
    'Recebimento-Sulamerica'  = 'Sulamerica-Recebimento'
    'Recebimento-Mediservice' = 'Mediservice-Recebimento'
    'Recebimento-PortoSeguro' = 'PortoSeguro-Recebimento'
    'Recebimento-Assim'       = 'Assim-Recebimento'
    'Recebimento-IAMSPE'      = 'IAMSPE-Recebimento'
    'Recebimento-Klini'       = 'Klini-Recebimento'
    'Recebimento-LeveSaude'   = 'LeveSaude-Recebimento'
    'Demonstrativo-Hapvida'   = 'Hapvida-Demonstrativo'
    'Demonstrativo-Unimed'    = 'Unimed-Demonstrativo'
    'Pagamento_Petrobras'     = 'Petrobras-Pagamento'
    'Faturamento - Orizon'    = 'Orizon-Faturamento'
    'TOTVS_Faturamento'       = 'TOTVS-Faturamento'
    'Feegow_Faturamento'      = 'Feegow-Faturamento'
    'Feegow_Guias_Lote'       = 'Feegow-GuiaLote'
    'Funcesp_Vivest'          = 'Funcesp-Vivest'
    'Amil_Automação'          = 'Amil-Automação'
}

foreach ($entry in $renames.GetEnumerator()) {
    $old = $entry.Key
    $new = $entry.Value
    if (-not (Test-Path -LiteralPath (Join-Path $root $old))) {
        if (Test-Path -LiteralPath (Join-Path $root $new)) {
            Write-Host "OK (ja renomeado): $old -> $new" -ForegroundColor DarkGray
        } else {
            Write-Host "Pulando (nao existe): $old" -ForegroundColor Yellow
        }
        continue
    }
    if (Test-Path -LiteralPath (Join-Path $root $new)) {
        throw "Destino ja existe: $new"
    }
    git mv -- "$old" "$new"
    Write-Host "Renomeado: $old -> $new" -ForegroundColor Green
}

Write-Host 'Concluido.' -ForegroundColor Cyan
