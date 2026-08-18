# Aguarda fim da orquestração INEP e gera relatório completo
$Root = Split-Path -Parent $PSScriptRoot
$LogDir = Join-Path $Root 'logs-inep'
$OrchestratorLog = Join-Path $LogDir 'orchestrator-monitor.log'

function Write-Mon([string]$msg) {
  $line = "[$(Get-Date -Format 'HH:mm:ss')] $msg"
  Add-Content -Path $OrchestratorLog -Value $line -Encoding UTF8
  Write-Host $line
}

Write-Mon 'Monitor iniciado — aguardando conclusão dos downloads INEP...'

# Aguarda processo do script run-inep-downloads.ps1 (powershell filho)
$deadline = (Get-Date).AddHours(8)
while ((Get-Date) -lt $deadline) {
  $running = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine -match 'run-inep-downloads\.ps1' }
  if (-not $running) {
    Write-Mon 'Orquestrador finalizado.'
    break
  }
  Start-Sleep -Seconds 60
}

Start-Sleep -Seconds 5
Write-Mon 'Gerando relatório completo...'
$reportScript = Join-Path $Root 'scripts\generate-inep-report.ps1'
& powershell -NoProfile -ExecutionPolicy Bypass -File $reportScript -Root $Root | Out-Null

$latest = Get-ChildItem (Join-Path $LogDir 'relatorio-inep-*.txt') -ErrorAction SilentlyContinue |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1

if ($latest) {
  Write-Mon "Relatório salvo: $($latest.FullName)"
  Copy-Item $latest.FullName (Join-Path $LogDir 'relatorio-inep-ULTIMO.txt') -Force
}

Write-Mon 'Monitor encerrado.'
