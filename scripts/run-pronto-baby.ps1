# Downloads Pronto Baby — Jul/2026 e Ago/2026 (ate 25/08/2026)
# Arquivos NOVOS vao para: Pronto Baby/downloads/{bot}/ (staging)
# Depois consolidados em: Pronto Baby/{Convenio}/{Unidade}/Demonstrativo.../
#
# Uso: powershell -File scripts/run-pronto-baby.ps1
$ErrorActionPreference = 'Continue'
$Root = Split-Path -Parent $PSScriptRoot
node (Join-Path $PSScriptRoot 'limpar-logs.js')
$LogDir = Join-Path $Root 'logs-pronto-baby'
$CredDir = Join-Path $Root 'Pronto Baby\credenciais'
$StagingRoot = Join-Path $Root 'Pronto Baby\downloads'
New-Item -ItemType Directory -Force -Path $LogDir, $StagingRoot | Out-Null

$env:CLINICA = 'Pronto Baby'
$env:LOGIN_MAX_ATTEMPTS = '1'

function Get-CredFile {
  param([string]$BotFolder, [string]$FileName = 'companies.local.json')
  Join-Path $CredDir (Join-Path $BotFolder $FileName)
}

function Get-StagingDir {
  param([string]$BotFolder)
  Join-Path $StagingRoot $BotFolder
}

function Invoke-Bot {
  param([string]$Name, [string]$WorkDir, [hashtable]$EnvExtra, [string]$Command)
  $log = Join-Path $LogDir "$Name.log"
  if (-not (Test-Path $WorkDir)) {
    Write-Host "PULANDO $Name - pasta nao encontrada"
    $tsSkip = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
    Add-Content $log "`n========== [$tsSkip] FIM $Name (exit=99) ==========`n" -Encoding UTF8
    return 99
  }
  $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  Add-Content $log "`n========== [$ts] INICIO $Name ==========`n" -Encoding UTF8
  Write-Host "`n>>> $Name ..."
  Push-Location $WorkDir
  try {
    foreach ($k in $EnvExtra.Keys) { Set-Item -Path "env:$k" -Value $EnvExtra[$k] }
    Invoke-Expression $Command 2>&1 | Tee-Object -FilePath $log -Append
    $code = $LASTEXITCODE
  } finally { Pop-Location }
  $ts2 = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  Add-Content $log "`n========== [$ts2] FIM $Name (exit=$code) ==========`n" -Encoding UTF8
  Write-Host "<<< $Name (exit=$code)"
  return $code
}

function Get-AmilDir {
  Get-ChildItem $Root -Directory | Where-Object { $_.Name -like 'Amil-Automa*' } | Select-Object -First 1 -ExpandProperty FullName
}

Write-Host "=== Pronto Baby | Jul/2026 - Ago/2026 (ate 25/08) ==="
Write-Host "Staging (arquivos novos): $StagingRoot"
Write-Host "Credenciais: $CredDir"

$pwProjects = @(
  'Bradesco-Recebimento', 'Sulamerica-Recebimento', 'Cassi-Recebimento',
  'Mediservice-Recebimento', 'PortoSeguro-Recebimento', 'LeveSaude-Recebimento', 'Klini-Recebimento'
)
foreach ($p in $pwProjects) {
  $dir = Join-Path $Root $p
  if ((Test-Path $dir) -and (Test-Path (Join-Path $dir 'package.json'))) {
    Push-Location $dir
    npx playwright install chromium 2>&1 | Out-Null
    Pop-Location
  }
}

$amilDir = Get-AmilDir
$bots = @(
  @{ Name='Assim'; Folder='Assim-Recebimento'; Cmd='npm run dev -- --all'; Env=@{ PERIODO_INICIAL='202607'; PERIODO_FINAL='202608' } },
  @{ Name='Bradesco'; Folder='Bradesco-Recebimento'; Cmd='npm run dev -- --all'; Env=@{ DATE_MODE='custom'; DATE_INITIAL='01/07/2026'; DATE_FINAL='25/08/2026' } },
  @{ Name='Cassi'; Folder='Cassi-Recebimento'; Cmd='npm run dev -- --all'; Env=@{ DATE_MODE='custom'; DATE_INITIAL='01/07/2026'; DATE_FINAL='25/08/2026' } },
  @{ Name='Klini'; Folder='Klini-Recebimento'; Cmd='npm run dev -- --all'; Env=@{ COMP_DE='07/2026'; COMP_ATE='08/2026' } },
  @{ Name='LeveSaude'; Folder='LeveSaude-Recebimento'; Cmd='npm run dev -- --all'; Env=@{ PERIODO_INICIAL='01/07/2026'; PERIODO_FINAL='25/08/2026' } },
  @{ Name='Mediservice'; Folder='Mediservice-Recebimento'; Cmd='npm run dev -- --all'; Env=@{ PERIODO_INICIAL='07/2026'; PERIODO_FINAL='08/2026' } },
  @{ Name='PortoSeguro'; Folder='PortoSeguro-Recebimento'; Cmd='npm run dev -- --company=all'; Env=@{ PERIODO_INICIAL='07/2026'; PERIODO_FINAL='08/2026' } },
  @{ Name='Sulamerica'; Folder='Sulamerica-Recebimento'; Cmd='npm run dev -- --all'; Env=@{ DATE_MODE='custom'; DATE_INITIAL='01/07/2026'; DATE_FINAL='25/08/2026' } }
)

if ($amilDir) {
  $bots = @(@{
    Name='Amil'
    Folder='Amil-Automação'
    Dir=$amilDir
    Env=@{ CLINICS_FILE=(Get-CredFile 'Amil-Automação' 'clinics.local.json'); WINDOW_MODE='headless' }
    Cmd='node src/runProntoBaby.js'
  }) + $bots
}

$summary = @()
foreach ($bot in $bots) {
  $workDir = if ($bot.Dir) { $bot.Dir } else { Join-Path $Root $bot.Folder }
  $envMap = @{}
  if ($bot.Env) { foreach ($k in $bot.Env.Keys) { $envMap[$k] = $bot.Env[$k] } }
  $envMap['COMPANIES_FILE'] = Get-CredFile $bot.Folder
  $envMap['DOWNLOADS_DIR'] = Get-StagingDir $bot.Folder
  New-Item -ItemType Directory -Force -Path $envMap['DOWNLOADS_DIR'] | Out-Null

  $code = Invoke-Bot -Name $bot.Name -WorkDir $workDir -EnvExtra $envMap -Command $bot.Cmd
  $summary += [PSCustomObject]@{ Bot = $bot.Name; ExitCode = $code }
}

Write-Host "`n>>> Consolidando em Pronto Baby/ ..."
Push-Location $Root
node scripts/consolidar-pronto-baby.js 2>&1 | Tee-Object -FilePath (Join-Path $LogDir 'consolidar.log') -Append
Pop-Location

$summary | Format-Table -AutoSize | Out-String | Tee-Object (Join-Path $LogDir 'resumo.txt')
Write-Host "`nArquivos organizados em: $(Join-Path $Root 'Pronto Baby')"
Write-Host "Staging bruto em: $StagingRoot"
Write-Host "Logs em: $LogDir"
