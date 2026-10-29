# Rodada Gastro imagem: 01/09/2026 a 27/10/2026 (competências set/2026–out/2026 onde for MM/AAAA)
$ErrorActionPreference = "Continue"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$env:FORCE_REDOWNLOAD = "true"
$env:CLINICA = "Gastro imagem"
$env:CLINICA_PASTA = "Gastro imagem"

node (Join-Path $Root "scripts\limpar-logs.js") 2>$null | Out-Null

$script:stepFailures = @()

function Run-Step($Label, $Dir, $Block) {
  Write-Host "`n========== $Label ==========" -ForegroundColor Cyan
  Push-Location (Join-Path $Root $Dir)
  try {
    & $Block
    if ($LASTEXITCODE -ne 0) {
      throw "exit code $LASTEXITCODE"
    }
    Write-Host "OK: $Label" -ForegroundColor Green
  } catch {
    Write-Host "FALHA: $Label — $_" -ForegroundColor Red
    $script:stepFailures += $Label
  } finally {
    Pop-Location
  }
}

Run-Step "Amil" "Amil-Automação" {
  npx --yes cross-env CLINICS_FILE=clinics.gastroimagem.local.json FORCE_REDOWNLOAD=true WINDOW_MODE=headless node src/runProntoBaby.js
}

Run-Step "Bradesco" "Bradesco-Recebimento" {
  $env:COMPANIES_FILE = "companies.gastroimagem.local.json"
  $env:CLINICA = "Gastro imagem"
  $env:DATE_MODE = "custom"
  $env:DATE_INITIAL = "01/09/2026"
  $env:DATE_FINAL = "27/10/2026"
  $env:FORCE_REDOWNLOAD = "true"
  npm run dev
}

Run-Step "Mediservice" "Mediservice-Recebimento" {
  $env:COMPANIES_FILE = "companies.gastroimagem.local.json"
  $env:CLINICA = "Gastro imagem"
  $env:PERIODO_INICIAL = "09/2026"
  $env:PERIODO_FINAL = "10/2026"
  $env:NODE_ENV = "production"
  npx playwright install chromium 2>$null | Out-Null
  npm run dev
}

Run-Step "SulAmerica" "Sulamerica-Recebimento" {
  $env:COMPANIES_FILE = "companies.gastroimagem.local.json"
  $env:CLINICA = "Gastro imagem"
  $env:DATE_MODE = "custom"
  $env:DATE_INITIAL = "01/09/2026"
  $env:DATE_FINAL = "27/10/2026"
  $env:NODE_ENV = "production"
  npx playwright install chromium 2>$null | Out-Null
  npm run dev
}

Run-Step "Porto Seguro" "PortoSeguro-Recebimento" {
  $env:COMPANIES_FILE = "companies.gastroimagem.local.json"
  $env:CLINICA = "Gastro imagem"
  $env:PERIODO_INICIAL = "09/2026"
  $env:PERIODO_FINAL = "10/2026"
  $env:FORCE_REDOWNLOAD = "true"
  # npm start usa dist/ antigo (ignora COMPANIES_FILE); src exige --company no batch.
  npm run dev -- --company=gastroimagem
}

Run-Step "CAPESESP" "CAPESESP" {
  $env:COMPANIES_FILE = "companies.gastro-imagem.local.json"
  $env:CLINICA = "Gastro imagem"
  $env:COMPETENCIA_INICIAL = "2026-09"
  $env:COMPETENCIA_FINAL = "2026-10"
  npm start
}

Run-Step "Petrobras" "Petrobras-DC&DP" {
  $env:CLINICA_PASTA = "Gastro imagem"
  $env:PETROBRAS_DATA_INICIAL = "01/09/2026"
  $env:FORCE_REDOWNLOAD = "true"
  npm start
}

# Portais GuiasTISS (MM/YYYY) — após CAPESESP o shell fica com COMPETENCIA_*=YYYY-MM;
# isso vence o .env e derruba config.js antes de abrir o browser.
$GastroCompetenciaGuiasTiss = {
  $env:COMPETENCIA_INICIAL = "09/2026"
  $env:COMPETENCIA_FINAL = "10/2026"
  $env:CLINICA = "Gastro imagem"
}

Run-Step "Life" "Life_Empresarial" {
  & $GastroCompetenciaGuiasTiss
  npm start
}
Run-Step "Camarj" "Camarj_DP" {
  & $GastroCompetenciaGuiasTiss
  npm start
}
Run-Step "Assefaz" "Assefaz" {
  & $GastroCompetenciaGuiasTiss
  npm start
}
Run-Step "Unafisco/Sindifisco" "Unafisco" {
  & $GastroCompetenciaGuiasTiss
  npm start
}
Run-Step "Real Grandeza" "RealGrandeza" {
  & $GastroCompetenciaGuiasTiss
  npm start
}
Run-Step "Unimed Leste" "UnimedFluminense" {
  & $GastroCompetenciaGuiasTiss
  npm start
}
Run-Step "Caberj" "Caberj" {
  $env:CLINICA = "Gastro imagem"
  $env:CABERJ_MES_INICIAL = "09/2026"
  $env:CABERJ_MES_FINAL = "10/2026"
  npm start
}
Run-Step "Integral Saude" "IntegralSaude" {
  $env:CLINICA = "Gastro imagem"
  $env:INTEGRALSAUDE_MES_INICIAL = "09/2026"
  $env:INTEGRALSAUDE_MES_FINAL = "10/2026"
  npm start
}
Run-Step "Camperj" "Camperj" {
  $env:CLINICA = "Gastro imagem"
  $env:CAMPERJ_MES_INICIAL = "09/2026"
  $env:CAMPERJ_MES_FINAL = "10/2026"
  npm start
}

Write-Host "`nRodada Gastro finalizada. Rode: node scripts/relatorio-downloads-gastro.js" -ForegroundColor Yellow
if ($script:stepFailures.Count -gt 0) {
  Write-Host "Falhas: $($script:stepFailures -join ', ')" -ForegroundColor Red
  exit 1
}
