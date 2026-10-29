# Santa Casa de Ourinhos — 01/09/2026 a 28/10/2026 (competências 09–10/2026 onde for MM/YYYY)
# npm escreve warnings no stderr — não usar Stop global ou o PowerShell aborta o step.
$ErrorActionPreference = "Continue"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$env:FORCE_REDOWNLOAD = "true"
$env:CLINICA = "Santa Casa de Ourinhos"
$env:CLINICA_PASTA = "Santa Casa de Ourinhos"
$env:CLINICAS_ROOT = "Arquivos_Dowloads_Clínicas"

$logDir = Join-Path $Root "logs-santa-casa-ourinhos"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$logFile = Join-Path $logDir ("rodada-{0:yyyyMMdd-HHmm}.log" -f (Get-Date))

$hadFailure = $false

function Run-Step($Label, $Dir, [scriptblock]$Block) {
  Write-Host "`n========== $Label ==========" -ForegroundColor Cyan
  $stepDir = Join-Path $Root $Dir
  if (-not (Test-Path $stepDir)) {
    Write-Host "FALHA $Label : pasta não encontrada: $stepDir" -ForegroundColor Red
    $script:hadFailure = $true
    return
  }
  Push-Location $stepDir
  try {
    & $Block 2>&1 | Tee-Object -FilePath $logFile -Append
    $code = $LASTEXITCODE
    if ($null -ne $code -and $code -ne 0) { throw "Exit code $code" }
    Write-Host "OK $Label" -ForegroundColor Green
  } catch {
    Write-Host "FALHA $Label : $_" -ForegroundColor Red
    $script:hadFailure = $true
  } finally {
    Pop-Location
  }
}

node scripts/limpar-logs.js | Tee-Object -FilePath $logFile -Append
if ($LASTEXITCODE -ne 0) {
  Write-Host "FALHA: limpar-logs.js (exit $LASTEXITCODE)" -ForegroundColor Red
  $hadFailure = $true
}

Run-Step "Funcesp/Vivest" "Funcesp-Vivest" {
  $env:DATE_MODE = "custom"
  $env:DATE_INITIAL = "01/09/2026"
  $env:DATE_FINAL = "28/10/2026"
  $env:HEADLESS = "true"
  npm run dev -- --company=santa-casa
}

Run-Step "Cassi" "Cassi-Recebimento" {
  $env:DATE_MODE = "custom"
  $env:DATE_INITIAL = "01/09/2026"
  $env:DATE_FINAL = "28/10/2026"
  $env:COMPANIES_FILE = "companies.santa-casa-ourinhos.local.json"
  $env:HEADLESS = "true"
  npm run dev
}

Run-Step "Mediservice" "Mediservice-Recebimento" {
  $env:PERIODO_INICIAL = "09/2026"
  $env:PERIODO_FINAL = "10/2026"
  $env:COMPANIES_FILE = "companies.santa-casa-ourinhos.local.json"
  $env:HEADLESS = "true"
  npm run dev
}

Run-Step "Bradesco" "Bradesco-Recebimento" {
  $env:DATE_MODE = "custom"
  $env:DATE_INITIAL = "01/09/2026"
  $env:DATE_FINAL = "28/10/2026"
  $env:COMPANIES_FILE = "companies.santa-casa-ourinhos.local.json"
  $env:HEADLESS = "true"
  npm run dev -- --company="Santa Casa Ourinhos"
}

Run-Step "Unimed Ourinhos" "Unimed-Demonstrativo" {
  if (-not $env:UNIMED_SENHA) {
    throw "Defina UNIMED_SENHA no ambiente antes de rodar este passo."
  }
  $env:UNIMED_USUARIO = if ($env:UNIMED_USUARIO) { $env:UNIMED_USUARIO } else { "53412144000111" }
  $env:UNIMED_MESES_ALVO = "09/2026,10/2026"
  $env:UNIMED_TIPOS = "pagamento,analise"
  $env:UNIMED_HEADLESS = "true"
  node baixarDemonstrativoUnimed.js
}

Run-Step "IAMSPE" "IAMSPE-Recebimento" {
  $env:IAMSPE_DATE_INITIAL = "01/09/2026"
  $env:IAMSPE_DATE_FINAL = "28/10/2026"
  $env:CLINICA_PASTA = "Santa Casa de Ourinhos"
  npm start -- --company=soc-scmi-ourinhos
}

Write-Host "`nLog: $logFile" -ForegroundColor Yellow
if ($hadFailure) { exit 1 }
