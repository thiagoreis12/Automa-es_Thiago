# Downloads Santa Casa de Cruzeiro - Jul/2025 a Jul/2026
$ErrorActionPreference = 'Continue'
$Root = Split-Path -Parent $PSScriptRoot
node (Join-Path $PSScriptRoot 'limpar-logs.js')
$LogDir = Join-Path $Root 'logs-cruzeiro'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

function Invoke-Bot {
  param([string]$Name, [string]$WorkDir, [string]$Command)
  if (-not (Test-Path $WorkDir)) {
    Write-Host "PULANDO $Name - pasta nao encontrada: $WorkDir"
    return 99
  }
  $log = Join-Path $LogDir "$Name.log"
  $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  Add-Content $log "`n========== [$ts] INICIO $Name ==========`n" -Encoding UTF8
  Write-Host "`n>>> $Name ..."
  Push-Location $WorkDir
  try {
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

Write-Host "=== Santa Casa de Cruzeiro | Jul/2025 - Jul/2026 ==="

# Playwright (Bradesco, Sulamerica, Cassi, Mediservice, Porto, Cabesp, Portal-Cas, gama, SJC, Amil, INB)
$pwProjects = @(
  'Bradesco-Recebimento', 'Sulamerica-Recebimento', 'Cassi-Recebimento',
  'Mediservice-Recebimento', 'PortoSeguro-Recebimento', 'Cabesp', 'Portal-Cas', 'gama-bot', 'Santa-Casa-SJC', 'Amil_Faturamentos', 'Plano_Medico_INB'
)
foreach ($p in $pwProjects) {
  $dir = Join-Path $Root $p
  if ((Test-Path $dir) -and (Test-Path (Join-Path $dir 'package.json'))) {
    Write-Host "Playwright install: $p"
    Push-Location $dir
    npx playwright install chromium 2>&1 | Out-Null
    Pop-Location
  }
}

$amilDir = Get-AmilDir
$bots = @(
  @{ Name='Economus'; Dir=(Join-Path $Root 'Economus'); Cmd='npm start' },
  @{ Name='gama-bot'; Dir=(Join-Path $Root 'gama-bot'); Cmd='npm run dev -- --company="Santa Casa Cruzeiro"' },
  @{ Name='Cassi'; Dir=(Join-Path $Root 'Cassi-Recebimento'); Cmd='npm run dev -- --company=Santa-Casa-Cruzeiro' },
  @{ Name='Bradesco'; Dir=(Join-Path $Root 'Bradesco-Recebimento'); Cmd='npm run dev -- --company="Santa Casa Cruzeiro"' },
  @{ Name='Sulamerica'; Dir=(Join-Path $Root 'Sulamerica-Recebimento'); Cmd='npm run dev -- --company="Santa Casa Cruzeiro"' },
  @{ Name='PortoSeguro'; Dir=(Join-Path $Root 'PortoSeguro-Recebimento'); Cmd='npm run dev -- --company=all' },
  @{ Name='Portal-Cas'; Dir=(Join-Path $Root 'Portal-Cas'); Cmd='npm run dev' },
  @{ Name='Cabesp'; Dir=(Join-Path $Root 'Cabesp'); Cmd='npm run dev' },
  @{ Name='Plano_Medico_INB'; Dir=(Join-Path $Root 'Plano_Medico_INB'); Cmd='npm run dev' },
  @{ Name='Santa-Casa-SJC'; Dir=(Join-Path $Root 'Santa-Casa-SJC'); Cmd='npm run dev -- --company=santa-casa-cruzeiro' },
  @{ Name='Mediservice'; Dir=(Join-Path $Root 'Mediservice-Recebimento'); Cmd='npm run dev -- --company="Santa Casa Cruzeiro"' }
)

if ($amilDir -and (Test-Path (Join-Path $amilDir 'config\clinics.santa-casa-cruzeiro.local.json'))) {
  $amilBots = @(@{ Name='Amil'; Dir=$amilDir; Cmd='$env:CLINICS_FILE="clinics.santa-casa-cruzeiro.local.json"; $env:WINDOW_MODE="headless"; node src/runProntoBaby.js "Santa Casa de Cruzeiro"' })
  $amilFatDir = Join-Path $Root 'Amil_Faturamentos'
  if (Test-Path $amilFatDir) {
    $amilBots += @(@{ Name='Amil-Faturamentos'; Dir=$amilFatDir; Cmd='npm start' })
  }
  $bots = $amilBots + $bots
} else {
  Write-Host "Amil: PULADO (crie config/clinics.santa-casa-cruzeiro.local.json com credenciais Amil)"
  Add-Content (Join-Path $LogDir 'Amil.log') "[$(Get-Date)] PULADO - sem clinics.santa-casa-cruzeiro.local.json" -Encoding UTF8
}

$summary = @()
foreach ($bot in $bots) {
  $code = Invoke-Bot -Name $bot.Name -WorkDir $bot.Dir -Command $bot.Cmd
  $summary += [PSCustomObject]@{ Bot = $bot.Name; ExitCode = $code }
}

$summary | Format-Table -AutoSize | Out-String | Tee-Object (Join-Path $LogDir 'resumo.txt')
Write-Host "`nLogs em: $LogDir"
