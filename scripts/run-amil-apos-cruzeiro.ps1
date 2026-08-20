# Aguarda fim da fila Cruzeiro e roda Amil Santa Casa de Cruzeiro
$ErrorActionPreference = 'Continue'
$Root = Split-Path -Parent $PSScriptRoot
$LogDir = Join-Path $Root 'logs-cruzeiro'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

function Get-AmilDir {
  Get-ChildItem $Root -Directory | Where-Object { $_.Name -like 'Amil-Automa*' } | Select-Object -First 1 -ExpandProperty FullName
}

Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Aguardando fila Cruzeiro terminar..."
while ($true) {
  $orc = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'run-cruzeiro\.ps1' }
  if (-not $orc) { break }
  Start-Sleep -Seconds 30
}

Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Fila Cruzeiro encerrada. Iniciando Amil..."
$amilDir = Get-AmilDir
if (-not $amilDir) {
  Write-Host "ERRO: pasta Amil-Automação nao encontrada"
  exit 1
}

$clinicFile = Join-Path $amilDir 'config\clinics.santa-casa-cruzeiro.local.json'
if (-not (Test-Path $clinicFile)) {
  Write-Host "ERRO: $clinicFile nao encontrado"
  exit 1
}

$log = Join-Path $LogDir 'Amil.log'
$ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
Add-Content $log "`n========== [$ts] INICIO Amil (apos fila) ==========`n" -Encoding UTF8

Push-Location $amilDir
try {
  $env:CLINICS_FILE = 'clinics.santa-casa-cruzeiro.local.json'
  $env:WINDOW_MODE = 'headless'
  node src/runProntoBaby.js "Santa Casa de Cruzeiro" 2>&1 | Tee-Object -FilePath $log -Append
  $code = $LASTEXITCODE
} finally {
  Pop-Location
}

$ts2 = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
Add-Content $log "`n========== [$ts2] FIM Amil (exit=$code) ==========`n" -Encoding UTF8
Add-Content (Join-Path $LogDir 'avisos.txt') "[$ts2] Amil - concluido exit=$code" -Encoding UTF8
Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Amil finalizado (exit=$code)"
