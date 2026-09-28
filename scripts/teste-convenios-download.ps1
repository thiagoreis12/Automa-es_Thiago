# Teste rapido: 1 unidade (PB) por convenio — login + tentativa de download
# Uso: powershell -File scripts/teste-convenios-download.ps1 [-SkipAssim] [-Only Amil,Bradesco]
param(
  [switch]$SkipAssim,
  [string[]]$Only = @()
)
$ErrorActionPreference = 'Continue'
$Root = Split-Path -Parent $PSScriptRoot
node (Join-Path $PSScriptRoot 'limpar-logs.js')
$TestRoot = Join-Path $Root 'teste-downloads'
$LogDir = Join-Path $Root 'logs-teste-convenios'
$CredDir = Join-Path $Root 'Pronto Baby\credenciais'
New-Item -ItemType Directory -Force -Path $TestRoot, $LogDir | Out-Null

$env:CLINICA = 'Pronto Baby'
$env:LOGIN_MAX_ATTEMPTS = '1'
$env:HEADLESS = 'true'
$env:NODE_ENV = 'production'

function Get-AmilDir {
  Get-ChildItem $Root -Directory | Where-Object { $_.Name -like 'Amil-Automa*' } | Select-Object -First 1 -ExpandProperty FullName
}

function Get-CredFile([string]$BotFolder, [string]$FileName = 'companies.local.json') {
  Join-Path $CredDir (Join-Path $BotFolder $FileName)
}

function Invoke-ConvenioTest {
  param(
    [string]$Name,
    [string]$WorkDir,
    [string]$Command,
    [hashtable]$EnvExtra = @{}
  )

  $log = Join-Path $LogDir "$Name.log"
  $dlDir = Join-Path $TestRoot $Name
  New-Item -ItemType Directory -Force -Path $dlDir | Out-Null

  if (-not (Test-Path $WorkDir)) {
    return [PSCustomObject]@{
      Convenio = $Name; Login = 'N/A'; Download = 'N/A'; Arquivos = 0
      ExitCode = 99; Erro = 'Pasta do bot nao encontrada'
    }
  }

  $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  "========== [$ts] INICIO $Name ==========" | Out-File $log -Encoding UTF8

  Push-Location $WorkDir
  try {
    foreach ($k in $EnvExtra.Keys) { Set-Item -Path "env:$k" -Value $EnvExtra[$k] }
    Set-Item -Path 'env:DOWNLOADS_DIR' -Value $dlDir
    Invoke-Expression $Command 2>&1 | Tee-Object -FilePath $log -Append
    $code = $LASTEXITCODE
  } finally { Pop-Location }

  $ts2 = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  "`n========== [$ts2] FIM $Name (exit=$code) ==========" | Add-Content $log -Encoding UTF8

  $logText = Get-Content $log -Raw -ErrorAction SilentlyContinue
  $files = (Get-ChildItem $dlDir -Recurse -File -ErrorAction SilentlyContinue).Count

  $loginOk = $true
  $loginErr = ''
  if ($logText -match '(?i)(Executable doesn''t exist|npx playwright install|browserType\.launch)') {
    $loginOk = $false
    $loginErr = 'Playwright/Chromium nao instalado ou indisponivel'
  }
  elseif ($logText -match '(?i)(login falhou|falha no login|senha incorreta|credenciais? invalid|usuario.*senha|nao autentic|authentication failed|formulario de login ainda visivel|permanece em /login)') {
    $loginOk = $false
    $loginErr = 'Possivel erro de login/senha (ver log)'
  }
  if ($logText -match '(?i)(login OK|logado com sucesso|Login detectado|Login completed|Already logged in)') {
    $loginOk = $true
  }

  $dlOk = $files -gt 0
  $dlErr = if (-not $dlOk) {
    if ($logText -match '(?i)(nenhum protocolo|nenhum convenio|sem movimento|0 XML|nenhum arquivo)') { 'Sem arquivos no periodo ou convenio vazio' }
    elseif ($code -ne 0) { "Processo encerrou com exit=$code" }
    else { 'Login OK mas nenhum arquivo baixado' }
  } else { '' }

  [PSCustomObject]@{
    Convenio = $Name
    Login = if ($loginOk) { 'OK' } else { 'FALHA' }
    Download = if ($dlOk) { 'OK' } else { 'FALHA' }
    Arquivos = $files
    ExitCode = $code
    Erro = @($loginErr, $dlErr) | Where-Object { $_ } | Select-Object -First 1
  }
}

$amilDir = Get-AmilDir
$amilClinics = Get-CredFile 'Amil-Automação' 'clinics.local.json'

$tests = @(
  @{ Name='Assim'; Dir='Assim-Recebimento'; Cmd='npm run dev -- --company=PB'; Env=@{ PERIODO_INICIAL='202607'; PERIODO_FINAL='202607'; COMPANIES_FILE=(Get-CredFile 'Assim-Recebimento') } },
  @{ Name='Bradesco'; Dir='Bradesco-Recebimento'; Cmd='npm run dev -- --company=pb'; Env=@{ DATE_MODE='custom'; DATE_INITIAL='01/07/2026'; DATE_FINAL='31/07/2026'; COMPANIES_FILE=(Get-CredFile 'Bradesco-Recebimento') } },
  @{ Name='Cassi'; Dir='Cassi-Recebimento'; Cmd='npm run dev -- --company=pb'; Env=@{ DATE_MODE='custom'; DATE_INITIAL='01/07/2026'; DATE_FINAL='31/07/2026'; COMPANIES_FILE=(Get-CredFile 'Cassi-Recebimento') } },
  @{ Name='Klini'; Dir='Klini-Recebimento'; Cmd='npm run dev -- --company=prontobaby'; Env=@{ COMP_DE='07/2026'; COMP_ATE='07/2026'; COMPANIES_FILE=(Get-CredFile 'Klini-Recebimento') } },
  @{ Name='LeveSaude'; Dir='LeveSaude-Recebimento'; Cmd='npm run dev -- --company=pb'; Env=@{ PERIODO_INICIAL='01/07/2026'; PERIODO_FINAL='31/07/2026'; COMPANIES_FILE=(Get-CredFile 'LeveSaude-Recebimento') } },
  @{ Name='Mediservice'; Dir='Mediservice-Recebimento'; Cmd='npm run dev -- --company=pb'; Env=@{ PERIODO_INICIAL='07/2026'; PERIODO_FINAL='07/2026'; COMPANIES_FILE=(Get-CredFile 'Mediservice-Recebimento') } },
  @{ Name='PortoSeguro'; Dir='PortoSeguro-Recebimento'; Cmd='npm run dev -- --company=pb'; Env=@{ PERIODO_INICIAL='07/2026'; PERIODO_FINAL='07/2026'; COMPANIES_FILE=(Get-CredFile 'PortoSeguro-Recebimento') } },
  @{ Name='RecebimentoPorto'; Dir='Recebimento-PortoSeguro'; Cmd='npm run dev -- --company=prontobabyltda'; Env=@{ PERIODO='07/2026'; PERIODO_INICIAL='07/2026'; PERIODO_FINAL='07/2026'; COMPANIES_FILE=(Join-Path $Root 'Recebimento-PortoSeguro\companies.local.json') } },
  @{ Name='Sulamerica'; Dir='Sulamerica-Recebimento'; Cmd='npm run dev -- --company=pb'; Env=@{ DATE_MODE='custom'; DATE_INITIAL='01/07/2026'; DATE_FINAL='31/07/2026'; COMPANIES_FILE=(Get-CredFile 'Sulamerica-Recebimento') } }
)

if ($amilDir -and (Test-Path $amilClinics)) {
  $tests = @(@{
    Name='Amil'; Dir=$amilDir
    Cmd='node src/runProntoBaby.js PB 07/2026'
    Env=@{ CLINICS_FILE=$amilClinics; WINDOW_MODE='headless' }
  }) + $tests
}

$results = @()
foreach ($t in $tests) {
  if ($SkipAssim -and $t.Name -eq 'Assim') { continue }
  if ($Only.Count -gt 0 -and ($Only -notcontains $t.Name)) { continue }
  Write-Host "`n=== Testando $($t.Name) ==="
  $workDir = if ($t.Dir -match '^[A-Z]:\\') { $t.Dir } else { Join-Path $Root $t.Dir }
  $results += Invoke-ConvenioTest -Name $t.Name -WorkDir $workDir -Command $t.Cmd -EnvExtra $t.Env
}

$reportPath = Join-Path $LogDir 'relatorio.json'
$results | ConvertTo-Json -Depth 4 | Set-Content $reportPath -Encoding UTF8
$results | Format-Table -AutoSize
Write-Host "`nRelatorio: $reportPath"
Write-Host "Downloads: $TestRoot"
Write-Host "Logs: $LogDir"
