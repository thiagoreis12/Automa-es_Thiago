# Renomeia pastas para o padrao Convenio-Tipo (ex.: Bradesco-Recebimento).
# Uso: powershell -File scripts/rename-folders.ps1

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root

$renames = [ordered]@{
    'Bradesco-Recebimento'    = 'Bradesco-Recebimento'
    'Cassi-Recebimento'       = 'Cassi-Recebimento'
    'Sulamerica-Recebimento'  = 'Sulamerica-Recebimento'
    'Mediservice-Recebimento' = 'Mediservice-Recebimento'
    'PortoSeguro-Recebimento' = 'PortoSeguro-Recebimento'
    'Assim-Recebimento'       = 'Assim-Recebimento'
    'IAMSPE-Recebimento'      = 'IAMSPE-Recebimento'
    'Klini-Recebimento'       = 'Klini-Recebimento'
    'LeveSaude-Recebimento'   = 'LeveSaude-Recebimento'
    'Hapvida-Demonstrativo'   = 'Hapvida-Demonstrativo'
    'Unimed-Demonstrativo'    = 'Unimed-Demonstrativo'
    'Petrobras-Pagamento'     = 'Petrobras-Pagamento'
    'Orizon-Faturamento'    = 'Orizon-Faturamento'
    'TOTVS-Faturamento'       = 'TOTVS-Faturamento'
    'Feegow-Faturamento'      = 'Feegow-Faturamento'
    'Feegow-GuiaLote'       = 'Feegow-GuiaLote'
    'Funcesp-Vivest'          = 'Funcesp-Vivest'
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
