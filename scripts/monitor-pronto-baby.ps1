# Monitora conclusao de cada convenio na fila Pronto Baby
$Root = Split-Path -Parent $PSScriptRoot
$LogDir = Join-Path $Root 'logs-pronto-baby'
$StatusFile = Join-Path $LogDir 'status-convenios.txt'
$OrchestratorLog = Join-Path $LogDir '_orchestrator-live.txt'

$bots = @('Amil','Assim','Bradesco','Cassi','Klini','LeveSaude','Mediservice','PortoSeguro','Sulamerica')
$done = @{}

"=== Monitor iniciado $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ===" | Out-File $StatusFile -Encoding UTF8

while ($true) {
  foreach ($bot in $bots) {
    if ($done[$bot]) { continue }
    $log = Join-Path $LogDir "$bot.log"
    if (-not (Test-Path $log)) { continue }
    $content = Get-Content $log -Raw -ErrorAction SilentlyContinue
    if ($content -match 'FIM ' + [regex]::Escape($bot) + ' \(exit=') { continue }
    # Detecta fim via marcador no orchestrator ou log parado + exit no resumo
  }

  # Le terminal do orchestrator via logs individuais: bot terminou quando log tem "exit=" no footer adicionado pelo script
  foreach ($bot in $bots) {
    if ($done[$bot]) { continue }
    $log = Join-Path $LogDir "$bot.log"
    if (-not (Test-Path $log)) { continue }
    $tail = Get-Content $log -Tail 5 -ErrorAction SilentlyContinue | Out-String
    if ($tail -match "FIM $bot \(exit=(\d+)\)") {
      $code = $Matches[1]
      $done[$bot] = $true
      $msg = "[$(Get-Date -Format 'HH:mm:ss')] CONCLUIDO: $bot (exit=$code)"
      Add-Content $StatusFile $msg -Encoding UTF8
      Write-Host $msg
    }
  }

  if ($done.Count -ge $bots.Count) {
    Add-Content $StatusFile "[$(Get-Date -Format 'HH:mm:ss')] TODOS CONCLUIDOS" -Encoding UTF8
    break
  }

  # Detecta bot atual pelo log mais recentemente modificado sem footer FIM
  $active = Get-ChildItem $LogDir -Filter '*.log' -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -ne 'consolidar.log' -and $_.Name -notlike 'status*' } |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if ($active) {
    $name = $active.BaseName
    if (-not $done[$name]) {
      $line = "[$(Get-Date -Format 'HH:mm:ss')] EM ANDAMENTO: $name (log atualizado $(Get-Date $active.LastWriteTime -Format 'HH:mm:ss'))"
      Set-Content (Join-Path $LogDir 'status-atual.txt') $line -Encoding UTF8
    }
  }

  Start-Sleep -Seconds 30
}
