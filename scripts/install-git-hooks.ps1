# Instala o pre-commit hook neste repositorio (copia para .git/hooks/).
# Rode uma vez apos clonar, ou sempre que quiser reinstalar:
#   powershell -File scripts/install-git-hooks.ps1

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path -LiteralPath (Join-Path $root '.git'))) {
    Write-Host 'Execute dentro do repositorio Git.' -ForegroundColor Red
    exit 1
}

$source = Join-Path $root 'scripts\pre-commit'
$destDir = Join-Path $root '.git/hooks'
$dest = Join-Path $destDir 'pre-commit'

if (-not (Test-Path -LiteralPath $source)) {
    Write-Host "Arquivo nao encontrado: $source" -ForegroundColor Red
    exit 1
}

New-Item -ItemType Directory -Force -Path $destDir | Out-Null
Copy-Item -LiteralPath $source -Destination $dest -Force

Write-Host 'Hook pre-commit instalado em .git/hooks/pre-commit' -ForegroundColor Green
Write-Host 'Teste manual: powershell -File scripts/check-secrets.ps1' -ForegroundColor Gray
