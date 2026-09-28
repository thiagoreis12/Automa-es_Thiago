# Orquestra downloads INEP (01/2026 a 07/2026) em todos os convênios
$ErrorActionPreference = 'Continue'
$Root = Split-Path -Parent $PSScriptRoot
node (Join-Path $PSScriptRoot 'limpar-logs.js')
$LogDir = Join-Path $Root 'logs-inep'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

function Invoke-Bot {
  param(
    [string]$Name,
    [string]$WorkDir,
    [string]$Command
  )
  $log = Join-Path $LogDir "$Name.log"
  $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  Add-Content $log "`n========== [$ts] INICIO $Name ==========`n"
  Write-Host "`n>>> Iniciando $Name ..."
  Push-Location $WorkDir
  try {
    Invoke-Expression $Command 2>&1 | Tee-Object -FilePath $log -Append
    $code = $LASTEXITCODE
  } finally {
    Pop-Location
  }
  $ts2 = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  Add-Content $log "`n========== [$ts2] FIM $Name (exit=$code) ==========`n"
  Write-Host "<<< $Name finalizado (exit=$code)"
  return $code
}

function Move-UnimedFiles {
  $base = Join-Path $Root 'Unimed-Demonstrativo\downloads\INEP\Unimed'
  if (-not (Test-Path $base)) { return }
  $pag = Join-Path $base 'Demonstrativo de Pagamento'
  $ana = Join-Path $base 'Demonstrativo de Análise de Contas'
  New-Item -ItemType Directory -Force -Path $pag, $ana | Out-Null
  Get-ChildItem $base -File | ForEach-Object {
    if ($_.Name -match '_PAG_') {
      Move-Item $_.FullName (Join-Path $pag $_.Name) -Force
    } elseif ($_.Name -match '_ANA_') {
      Move-Item $_.FullName (Join-Path $ana $_.Name) -Force
    }
  }
}

$bots = @(
  @{ Name='Policlin'; Dir='Policlin'; Cmd='node baixarDemonstrativosPoliclin.js' },
  @{ Name='SaoFranciscoVida'; Dir='SaoFranciscoVida'; Cmd='node baixarDemonstrativosSaoFranciscoVida.js' },
  @{ Name='Hapvida'; Dir='Hapvida'; Cmd='node baixarDemonstrativoHapvida.js' },
  @{ Name='Hapvida_GNDI'; Dir='Hapvida_GNDI'; Cmd='node baixarDemonstrativoHapvida.js' },
  @{ Name='Unimed'; Dir='Unimed-Demonstrativo'; Cmd='node baixarDemonstrativoUnimed.js' },
  @{ Name='Amil'; Dir='Amil-Automação'; Cmd='$env:CLINICS_FILE="clinics.inep.local.json"; $env:WINDOW_MODE="headless"; node src/runProntoBaby.js INEP' },
  @{ Name='Sulamerica'; Dir='Sulamerica-Recebimento'; Cmd='npm run dev -- --company=inep' },
  @{ Name='Bradesco'; Dir='Bradesco-Recebimento'; Cmd='npm run dev -- --company=inep' },
  @{ Name='SantaCasaSJC'; Dir='Santa-Casa-SJC'; Cmd='npm run dev -- --company=inep' },
  @{ Name='Mediservice'; Dir='Mediservice-Recebimento'; Cmd='npm run dev -- --company=inep' }
)

$summary = @()
foreach ($bot in $bots) {
  $dir = Join-Path $Root $bot.Dir
  if (-not (Test-Path $dir)) {
    Write-Host "PULANDO $($bot.Name) - pasta nao encontrada"
    continue
  }
  $code = Invoke-Bot -Name $bot.Name -WorkDir $dir -Command $bot.Cmd
  if ($bot.Name -eq 'Unimed') { Move-UnimedFiles }
  $summary += [PSCustomObject]@{ Bot = $bot.Name; ExitCode = $code }
}

$summary | Format-Table -AutoSize | Out-String | Tee-Object (Join-Path $LogDir 'resumo.txt')
