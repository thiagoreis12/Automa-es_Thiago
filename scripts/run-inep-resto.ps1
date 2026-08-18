# Restante INEP: pula Hapvida e GNDI (retomar no final em modo visivel)
$ErrorActionPreference = 'Continue'
$Root = Split-Path -Parent $PSScriptRoot
$LogDir = Join-Path $Root 'logs-inep'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

function Invoke-Bot {
  param([string]$Name, [string]$WorkDir, [string]$Command)
  $log = Join-Path $LogDir "$Name.log"
  $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  Add-Content $log "`n========== [$ts] INICIO $Name ==========`n" -Encoding UTF8
  Write-Host "`n>>> Iniciando $Name ..."
  Push-Location $WorkDir
  try {
    Invoke-Expression $Command 2>&1 | Tee-Object -FilePath $log -Append
    $code = $LASTEXITCODE
  } finally { Pop-Location }
  $ts2 = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  Add-Content $log "`n========== [$ts2] FIM $Name (exit=$code) ==========`n" -Encoding UTF8
  Write-Host "<<< $Name finalizado (exit=$code)"
  return $code
}

function Move-UnimedFiles {
  $base = Join-Path $Root 'Unimed-Demonstrativo\downloads\INEP\Unimed'
  if (-not (Test-Path $base)) { return }
  $pag = Join-Path $base 'Demonstrativo de Pagamento'
  $ana = Join-Path $base 'Demonstrativo de Analise de Contas'
  New-Item -ItemType Directory -Force -Path $pag, $ana | Out-Null
  Get-ChildItem $base -File | ForEach-Object {
    if ($_.Name -match '_PAG_') { Move-Item $_.FullName (Join-Path $pag $_.Name) -Force }
    elseif ($_.Name -match '_ANA_') { Move-Item $_.FullName (Join-Path $ana $_.Name) -Force }
  }
}

$ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
Add-Content (Join-Path $LogDir 'Hapvida_GNDI.log') "`n========== [$ts] GNDI PULADO - mesmo problema de notificacao headless; retomar no final ==========`n" -Encoding UTF8
Write-Host ">>> Hapvida e GNDI PULADOS (retomar no final, modo visivel)"

$bots = @(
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
  if (-not (Test-Path $dir)) { Write-Host "PULANDO $($bot.Name)"; continue }
  $code = Invoke-Bot -Name $bot.Name -WorkDir $dir -Command $bot.Cmd
  if ($bot.Name -eq 'Unimed') { Move-UnimedFiles }
  $summary += [PSCustomObject]@{ Bot = $bot.Name; ExitCode = $code }
}

Write-Host "`n>>> Retomando Hapvida GNDI (modo visivel) ..."
$code = Invoke-Bot -Name 'Hapvida_GNDI' -WorkDir (Join-Path $Root 'Hapvida_GNDI') -Command '$env:HAPVIDA_HEADLESS="false"; node baixarDemonstrativoHapvida.js'
$summary += [PSCustomObject]@{ Bot = 'Hapvida_GNDI (retomada)'; ExitCode = $code }

Write-Host "`n>>> Retomando Hapvida (modo visivel) ..."
$code = Invoke-Bot -Name 'Hapvida' -WorkDir (Join-Path $Root 'Hapvida') -Command '$env:HAPVIDA_HEADLESS="false"; node baixarDemonstrativoHapvida.js'
$summary += [PSCustomObject]@{ Bot = 'Hapvida (retomada)'; ExitCode = $code }

$summary | Format-Table -AutoSize | Out-String | Tee-Object (Join-Path $LogDir 'resumo-resto.txt')
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Root 'scripts\generate-inep-report.ps1') -Root $Root | Out-Null
