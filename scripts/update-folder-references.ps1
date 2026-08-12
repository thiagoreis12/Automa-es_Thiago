# Atualiza referencias de caminho apos rename Convenio-Tipo.
# Uso: powershell -File scripts/update-folder-references.ps1

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

$replacements = [ordered]@{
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
