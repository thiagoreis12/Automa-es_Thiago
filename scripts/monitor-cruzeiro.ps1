# Monitora conclusao de cada bot Cruzeiro e registra avisos
$Root = Split-Path -Parent $PSScriptRoot
$LogDir = Join-Path $Root 'logs-cruzeiro'
$StatusFile = Join-Path $LogDir 'avisos.txt'
$Ordem = @('Amil','Amil-Faturamentos','Economus','gama-bot','Cassi','Bradesco','Sulamerica','PortoSeguro','Portal-Cas','Cabesp','Plano_Medico_INB','Santa-Casa-SJC','Mediservice')

New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
if (-not (Test-Path $StatusFile)) { Set-Content $StatusFile '' -Encoding UTF8 }

$avisados = @{}
Get-Content $StatusFile -Encoding UTF8 -ErrorAction SilentlyContinue | ForEach-Object {
  if ($_ -match '^\[(.+?)\] (.+?) - ') { $avisados[$Matches[2]] = $true }
}

function Registrar([string]$bot, [string]$msg) {
  if ($avisados[$bot]) { return }
  $line = "[$(Get-Date -Format 'dd/MM HH:mm:ss')] $bot - $msg"
  Add-Content $StatusFile $line -Encoding UTF8
  $avisados[$bot] = $true
  Write-Host $line
}

Write-Host "Monitor Cruzeiro iniciado. Avisos em: $StatusFile"

while ($true) {
  $orc = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'run-cruzeiro\.ps1' }
  foreach ($bot in $Ordem) {
    $log = Join-Path $LogDir "$bot.log"
    if (-not (Test-Path $log)) { continue }
    $raw = Get-Content $log -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
    if (-not $raw) { $raw = Get-Content $log -Raw -Encoding Unicode -ErrorAction SilentlyContinue }
    if ($raw -match "FIM $bot \(exit=(\d+)\)") {
      $exit = $Matches[1]
      $status = if ($exit -eq '0') { 'concluido OK' } else { "concluido com exit=$exit" }
      Registrar $bot $status
    }
  }
  if (-not $orc) {
    $faltam = $Ordem | Where-Object { -not $avisados.ContainsKey($_) }
    foreach ($b in $faltam) {
      $log = Join-Path $LogDir "$b.log"
      if (-not (Test-Path $log)) { Registrar $b 'nao executado / pulado' }
    }
    Registrar 'TODOS' 'fila encerrada'
    Write-Host "`n>>> Gerando relatorio completo..."
    & (Join-Path $PSScriptRoot 'relatorio-cruzeiro.ps1')
    break
  }
  Start-Sleep -Seconds 30
}
