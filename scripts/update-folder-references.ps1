# Atualiza referencias de caminho apos rename Convenio-Tipo.
# Uso: powershell -File scripts/update-folder-references.ps1

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

$replacements = [ordered]@{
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

$skipDirs = @('node_modules', '.git', 'downloads', '.venv', 'venv', 'dist', 'Pronto Baby', '.claude')
$extensions = @('.md', '.js', '.ts', '.py', '.json', '.bat', '.ps1', '.example', '.yml', '.yaml', '.txt')

$files = Get-ChildItem -LiteralPath $root -Recurse -File -ErrorAction SilentlyContinue | Where-Object {
    $rel = $_.FullName.Substring($root.Length + 1)
    $skip = $false
    foreach ($d in $skipDirs) {
        if ($rel -like "$d*") { $skip = $true; break }
    }
    if ($skip) { return $false }
    $ext = $_.Extension.ToLowerInvariant()
    ($extensions -contains $ext) -or ($_.Name -eq '.env.example') -or ($_.Name -eq '.gitignore')
}

$changed = 0
foreach ($file in $files) {
    $content = [System.IO.File]::ReadAllText($file.FullName)
    $original = $content
    foreach ($entry in $replacements.GetEnumerator()) {
        $content = $content.Replace($entry.Key, $entry.Value)
    }
    if ($content -ne $original) {
        [System.IO.File]::WriteAllText($file.FullName, $content)
        $changed++
        Write-Host "Atualizado: $($file.FullName.Substring($root.Length + 1))"
    }
}

Write-Host "Arquivos alterados: $changed" -ForegroundColor Cyan
