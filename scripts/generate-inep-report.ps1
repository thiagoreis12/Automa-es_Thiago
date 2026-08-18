# Relatório completo dos downloads INEP (01/2026 a 07/2026)
param(
  [string]$Root = (Split-Path -Parent $PSScriptRoot),
  [string]$LogDir = '',
  [string]$OutputFile = ''
)

if (-not $LogDir) { $LogDir = Join-Path $Root 'logs-inep' }
if (-not $OutputFile) {
  $OutputFile = Join-Path $LogDir ("relatorio-inep-{0:yyyy-MM-dd_HH-mm}.txt" -f (Get-Date))
}

$periodo = '01/2026 a 07/2026'
$lines = @()
function Add-Line([string]$t = '') { $script:lines += $t }

Add-Line '================================================================'
Add-Line '  RELATÓRIO COMPLETO — DOWNLOADS INEP'
Add-Line "  Período: $periodo"
Add-Line "  Gerado em: $(Get-Date -Format 'dd/MM/yyyy HH:mm:ss')"
Add-Line '================================================================'
Add-Line ''

# --- Bots e pastas esperadas ---
$bots = @(
  @{
    Name = 'Policlin'
    Paths = @(
      'Policlin\downloads\INEP\Policlin\Demonstrativo de Análise de Contas',
      'Policlin\downloads\INEP\Policlin\Demonstrativo de Pagamento'
    )
    Log = 'Policlin.log'
  },
  @{
    Name = 'São Francisco Vida'
    Paths = @(
      'SaoFranciscoVida\downloads\INEP\São Francisco Vida\Demonstrativo de Análise de Contas',
      'SaoFranciscoVida\downloads\INEP\São Francisco Vida\Demonstrativo de Pagamento'
    )
    Log = 'SaoFranciscoVida.log'
  },
  @{
    Name = 'Hapvida'
    Paths = @('Hapvida\downloads\INEP\Hapvida\Demonstrativo de Pagamento')
    Log = 'Hapvida.log'
  },
  @{
    Name = 'Hapvida GNDI'
    Paths = @('Hapvida_GNDI\downloads\INEP\Hapvida_GNDI\Demonstrativo de Pagamento')
    Log = 'Hapvida_GNDI.log'
  },
  @{
    Name = 'Unimed'
    Paths = @(
      'Unimed-Demonstrativo\downloads\INEP\Unimed\Demonstrativo de Análise de Contas',
      'Unimed-Demonstrativo\downloads\INEP\Unimed\Demonstrativo de Pagamento',
      'Unimed-Demonstrativo\downloads\INEP\Unimed'
    )
    Log = 'Unimed.log'
  },
  @{
    Name = 'Amil'
    Paths = @(
      'Amil-Automação\downloads\INEP\Amil\Demonstrativo de Conta',
      'Amil-Automação\downloads\INEP\Amil\Demonstrativo de Pagamento'
    )
    Log = 'Amil.log'
  },
  @{
    Name = 'SulAmérica'
    Paths = @('Sulamerica-Recebimento\downloads')
    Log = 'Sulamerica.log'
    Filter = { param($f) $f.FullName -match 'INEP' }
  },
  @{
    Name = 'Bradesco'
    Paths = @(
      'Bradesco-Recebimento\downloads\XML\INEP',
      'Bradesco-Recebimento\downloads\XML-Demonstrativo\INEP'
    )
    Log = 'Bradesco.log'
  },
  @{
    Name = 'Santa Casa SJC'
    Paths = @('Santa-Casa-SJC\downloads\INEP')
    Log = 'SantaCasaSJC.log'
  },
  @{
    Name = 'Mediservice'
    Paths = @(
      'Mediservice-Recebimento\downloads\INEP\Analise',
      'Mediservice-Recebimento\downloads\INEP\Pagamento'
    )
    Log = 'Mediservice.log'
  }
)

function Get-LogText([string]$logPath) {
  if (-not (Test-Path $logPath)) { return $null }
  try {
    return Get-Content $logPath -Raw -Encoding Unicode
  } catch {
    try { return Get-Content $logPath -Raw -Encoding UTF8 } catch { return $null }
  }
}

function Get-LogExitHint([string]$text) {
  if (-not $text) { return 'Sem log' }
  if ($text -match 'exit=(\d+)') { return "Exit code $($Matches[1])" }
  if ($text -match 'Erro fatal|FATAL|failed|falhou') { return 'Possível falha (ver log)' }
  if ($text -match 'finalizad|Conclu|sucesso|OK') { return 'Concluído (ver log)' }
  return 'Status indefinido'
}

$totalArquivos = 0
$totalBytes = 0
$resumoBots = @()

foreach ($bot in $bots) {
  Add-Line "----------------------------------------------------------------"
  Add-Line "  $($bot.Name)"
  Add-Line "----------------------------------------------------------------"

  $botFiles = @()
  $botBytes = 0

  foreach ($rel in $bot.Paths) {
    $full = Join-Path $Root $rel
    if (-not (Test-Path $full)) {
      Add-Line "  [pasta não encontrada] $rel"
      continue
    }
    $files = Get-ChildItem -Path $full -Recurse -File -ErrorAction SilentlyContinue
    if ($bot.Filter) { $files = $files | Where-Object { & $bot.Filter $_ } }
    # Evita contar arquivos duplicados se pasta pai já inclui subpastas
    if ($rel -notmatch 'Unimed\\Unimed$') {
      foreach ($f in $files) {
        if ($botFiles.Id -notcontains $f.FullName) {
          $botFiles += $f
          $botBytes += $f.Length
        }
      }
    }
  }

  # Unimed: deduplica contando só folhas (não pasta raiz se subpastas existem)
  if ($bot.Name -eq 'Unimed') {
    $botFiles = @()
    $botBytes = 0
    foreach ($rel in $bot.Paths) {
      $full = Join-Path $Root $rel
      if (Test-Path $full) {
        Get-ChildItem $full -Recurse -File | ForEach-Object {
          if ($_.DirectoryName -notmatch 'Demonstrativo de') {
            if ($_.Name -match '_PAG_|_ANA_') {
              $botFiles += $_
              $botBytes += $_.Length
            }
          } else {
            $botFiles += $_
            $botBytes += $_.Length
          }
        }
      }
    }
    $botFiles = $botFiles | Sort-Object FullName -Unique
    $botBytes = ($botFiles | Measure-Object -Property Length -Sum).Sum
  }

  $count = $botFiles.Count
  $totalArquivos += $count
  $totalBytes += $botBytes

  Add-Line "  Arquivos baixados: $count"
  Add-Line ("  Tamanho total: {0:N2} MB" -f ($botBytes / 1MB))

  foreach ($rel in $bot.Paths) {
    $full = Join-Path $Root $rel
    if (Test-Path $full) {
      $n = (Get-ChildItem $full -Recurse -File -ErrorAction SilentlyContinue).Count
      Add-Line "  → $rel ($n arquivos)"
    }
  }

  if ($count -gt 0) {
    Add-Line '  Amostra de arquivos:'
    $botFiles | Sort-Object Name | Select-Object -First 8 | ForEach-Object {
      Add-Line "    • $($_.Name)"
    }
    if ($count -gt 8) { Add-Line "    ... e mais $($count - 8) arquivo(s)" }
  }

  $logPath = Join-Path $LogDir $bot.Log
  $logText = Get-LogText $logPath
  $status = Get-LogExitHint $logText
  Add-Line "  Log: $(if (Test-Path $logPath) { $bot.Log } else { 'não gerado' })"
  Add-Line "  Status execução: $status"

  if ($logText) {
    $erros = [regex]::Matches($logText, '(?i)(erro|timeout|falha|failed)[^\n]{0,80}') | Select-Object -First 5
    if ($erros.Count -gt 0) {
      Add-Line '  Alertas no log:'
      foreach ($e in $erros) { Add-Line "    ⚠ $($e.Value.Trim())" }
    }
  }

  $resumoBots += [PSCustomObject]@{
    Convenio = $bot.Name
    Arquivos = $count
    MB = [math]::Round($botBytes / 1MB, 2)
    Status = if ($count -gt 0) { 'OK' } elseif ($status -match 'Concluído') { 'Sem arquivos' } else { 'Verificar' }
  }
  Add-Line ''
}

Add-Line '================================================================'
Add-Line '  RESUMO GERAL'
Add-Line '================================================================'
Add-Line "  Total de arquivos: $totalArquivos"
Add-Line ("  Tamanho total: {0:N2} MB" -f ($totalBytes / 1MB))
Add-Line ''
Add-Line '  Por convênio:'
foreach ($r in $resumoBots) {
  Add-Line ("    {0,-22} {1,4} arquivos  {2,8} MB  [{3}]" -f $r.Convenio, $r.Arquivos, $r.MB, $r.Status)
}
Add-Line ''
Add-Line '  Logs detalhados em: logs-inep\'
Add-Line '================================================================'

$text = $lines -join "`r`n"
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$text | Out-File -FilePath $OutputFile -Encoding UTF8
Write-Output $OutputFile
Write-Output $text
