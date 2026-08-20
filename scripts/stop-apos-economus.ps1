# Para a fila Cruzeiro assim que Economus terminar (nao roda os demais convenios)
$Root = Split-Path -Parent $PSScriptRoot
$LogDir = Join-Path $Root 'logs-cruzeiro'
$Log = Join-Path $LogDir 'Economus.log'
$Flag = Join-Path $LogDir 'PARAR_APOS_ECONOMUS.flag'

New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
Set-Content $Flag (Get-Date -Format 'o') -Encoding UTF8
Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Aguardando Economus terminar para parar tudo..."

while ($true) {
  if (Test-Path $Log) {
    $raw = Get-Content $Log -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
    if (-not $raw) { $raw = Get-Content $Log -Raw -Encoding Unicode -ErrorAction SilentlyContinue }
    if ($raw -match 'FIM Economus \(exit=\d+\)') {
      Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Economus finalizado. Encerrando automacao..."
      break
    }
  }
  Start-Sleep -Seconds 15
}

Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -match 'run-cruzeiro\.ps1|run-amil-apos|monitor-cruzeiro|runProntoBaby|gama-bot|Cassi-Recebimento|Bradesco-Recebimento|Sulamerica|PortoSeguro|Portal-Cas|Cabesp|Santa-Casa-SJC|Mediservice-Recebimento' } |
  ForEach-Object {
    Write-Host "Parando PID $($_.ProcessId)"
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
  }

Add-Content (Join-Path $LogDir 'avisos.txt') "[$(Get-Date -Format 'dd/MM HH:mm:ss')] SISTEMA - automacao parada apos Economus (pedido do usuario)" -Encoding UTF8
Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Automacao parada por completo."
