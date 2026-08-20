# Relatorio completo - Santa Casa de Cruzeiro (Jul/2025 a Jul/2026)
param(
  [string]$Clinica = 'Santa Casa de Cruzeiro'
)

$Root = Split-Path -Parent $PSScriptRoot
$LogDir = Join-Path $Root 'logs-cruzeiro'
$OutTxt = Join-Path $LogDir 'relatorio-completo.txt'
$OutMd = Join-Path $LogDir 'relatorio-completo.md'

$Ordem = @(
  'Amil', 'Amil-Faturamentos', 'Economus', 'gama-bot', 'Cassi', 'Bradesco',
  'Sulamerica', 'PortoSeguro', 'Portal-Cas', 'Cabesp', 'Plano_Medico_INB', 'Santa-Casa-SJC', 'Mediservice'
)

$BotDirs = @{
  'Amil'              = @((Get-ChildItem $Root -Directory | Where-Object { $_.Name -like 'Amil-Automa*' } | Select-Object -First 1 -ExpandProperty FullName), 'downloads')
  'Amil-Faturamentos' = @('Amil_Faturamentos', 'downloads')
  'Economus'          = @('Economus', 'downloads')
  'gama-bot'          = @('gama-bot', 'downloads')
  'Cassi'             = @('Cassi-Recebimento', 'downloads')
  'Bradesco'          = @('Bradesco-Recebimento', 'downloads')
  'Sulamerica'        = @('Sulamerica-Recebimento', 'downloads')
  'PortoSeguro'       = @('PortoSeguro-Recebimento', 'downloads')
  'Portal-Cas'        = @('Portal-Cas', 'downloads')
  'Cabesp'            = @('Cabesp', 'downloads')
  'Plano_Medico_INB'  = @('Plano_Medico_INB', 'downloads')
  'Santa-Casa-SJC'    = @('Santa-Casa-SJC', 'downloads')
  'Mediservice'       = @('Mediservice-Recebimento', 'downloads')
}

function Read-LogText([string]$Path) {
  if (-not (Test-Path $Path)) { return $null }
  $raw = Get-Content $Path -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
  if (-not $raw) { $raw = Get-Content $Path -Raw -Encoding Unicode -ErrorAction SilentlyContinue }
  return $raw
}

function Get-BotStatus([string]$Bot) {
  $log = Join-Path $LogDir "$Bot.log"
  $raw = Read-LogText $log
  if (-not $raw) {
    return [PSCustomObject]@{ Bot = $Bot; Status = 'NAO EXECUTADO'; ExitCode = $null; Inicio = $null; Fim = $null }
  }
  $exit = $null
  $inicio = $null
  $fim = $null
  if ($raw -match '\[([^\]]+)\] INICIO ' + [regex]::Escape($Bot)) { $inicio = $Matches[1] }
  if ($raw -match '\[([^\]]+)\] FIM ' + [regex]::Escape($Bot) + ' \(exit=(\d+)\)') {
    $fim = $Matches[1]
    $exit = [int]$Matches[2]
  }
  $status = if ($null -eq $exit) { 'EM ANDAMENTO / INCOMPLETO' }
            elseif ($exit -eq 0) { 'OK' }
            else { "ERRO (exit=$exit)" }
  [PSCustomObject]@{ Bot = $Bot; Status = $status; ExitCode = $exit; Inicio = $inicio; Fim = $fim }
}

function Find-ClinicaFiles([string[]]$Parts) {
  $base = $Root
  foreach ($p in $Parts) { $base = Join-Path $base $p }
  if (-not (Test-Path $base)) { return @() }
  Get-ChildItem $base -Recurse -File -ErrorAction SilentlyContinue |
    Where-Object {
      $_.FullName -match [regex]::Escape($Clinica) -or
      $_.DirectoryName -match 'Cruzeiro' -or
      ($Parts[0] -eq 'Economus' -and $_.FullName -match [regex]::Escape($Clinica))
    }
}

function Count-ByExtension($files) {
  $files | Group-Object Extension | Sort-Object Count -Descending |
    ForEach-Object { "$($_.Name): $($_.Count)" }
}

$ts = Get-Date -Format 'dd/MM/yyyy HH:mm:ss'
$lines = @()
$md = @()

$lines += "================================================================"
$lines += " RELATORIO COMPLETO - $Clinica"
$lines += " Periodo: Jul/2025 a Jul/2026"
$lines += " Gerado em: $ts"
$lines += "================================================================"
$lines += ""

$md += "# Relatorio - $Clinica"
$md += ""
$md += "- **Periodo:** Jul/2025 a Jul/2026"
$md += "- **Gerado em:** $ts"
$md += ""

$totalArquivos = 0
$botResults = @()

$lines += "--- RESUMO POR CONVENIO ---"
$md += "## Resumo por convenio"
$md += ""
$md += "| Convenio | Status | Exit | Arquivos | Pastas com download |"
$md += "|----------|--------|------|----------|---------------------|"

foreach ($bot in $Ordem) {
  $st = Get-BotStatus $bot
  $parts = $BotDirs[$bot]
  $files = @()
  if ($parts) {
    $files = @(Find-ClinicaFiles $parts)
    if ($files.Count -eq 0 -and $parts[0]) {
      $dlRoot = Join-Path (Join-Path $Root $parts[0]) $parts[1]
      if (Test-Path $dlRoot) {
        $files = @(Get-ChildItem $dlRoot -Recurse -File -ErrorAction SilentlyContinue |
          Where-Object { $_.FullName -match 'Cruzeiro' })
      }
    }
  }
  $count = $files.Count
  $totalArquivos += $count
  $pastas = ($files | ForEach-Object { $_.DirectoryName } | Sort-Object -Unique)
  $pastasResumo = if ($pastas.Count -eq 0) { '(nenhum)' } else { ($pastas | ForEach-Object { $_.Replace($Root, '.') }) -join '; ' }

  $botResults += [PSCustomObject]@{
    Bot = $bot
    Status = $st.Status
    ExitCode = $st.ExitCode
    Arquivos = $count
    Pastas = $pastasResumo
    FileList = $files
    Inicio = $st.Inicio
    Fim = $st.Fim
  }

  $lines += ""
  $lines += "[$bot] $($st.Status) | arquivos: $count | exit: $($st.ExitCode)"
  if ($st.Inicio) { $lines += "  Inicio: $($st.Inicio)" }
  if ($st.Fim) { $lines += "  Fim:    $($st.Fim)" }
  if ($count -gt 0) {
    $ext = Count-ByExtension $files
    $lines += "  Tipos: $(($ext) -join ', ')"
    $lines += "  Pastas:"
    foreach ($p in ($pastas | Select-Object -First 8)) {
      $lines += "    - $($p.Replace($Root, '.'))"
    }
    if ($pastas.Count -gt 8) { $lines += "    ... (+$($pastas.Count - 8) pastas)" }
  }

  $md += "| $bot | $($st.Status) | $($st.ExitCode) | $count | $($pastasResumo.Substring(0, [Math]::Min(80, $pastasResumo.Length))) |"
}

$lines += ""
$lines += "================================================================"
$lines += " TOTAL GERAL: $totalArquivos arquivo(s) encontrados"
$ok = ($botResults | Where-Object { $_.Status -eq 'OK' }).Count
$err = ($botResults | Where-Object { $_.Status -like 'ERRO*' }).Count
$pend = ($botResults | Where-Object { $_.Status -notin @('OK') -and $_.Status -notlike 'ERRO*' }).Count
$lines += " Convenios OK: $ok | Com erro: $err | Pendente/nao rodou: $pend"
$lines += "================================================================"

$md += ""
$md += "## Totais"
$md += ""
$md += "- **Arquivos baixados (contagem):** $totalArquivos"
$md += "- **Convenios OK:** $ok"
$md += "- **Convenios com erro:** $err"
$md += "- **Pendentes / nao executados:** $pend"
$md += ""

$md += "## Detalhes por convenio"
$md += ""

foreach ($r in $botResults) {
  $md += "### $($r.Bot)"
  $md += "- Status: **$($r.Status)**"
  if ($r.Inicio) { $md += "- Inicio: $($r.Inicio)" }
  if ($r.Fim) { $md += "- Fim: $($r.Fim)" }
  $md += "- Arquivos: $($r.Arquivos)"
  if ($r.Arquivos -gt 0) {
    $md += "- Arquivos:"
    foreach ($f in ($r.FileList | Select-Object -First 30)) {
      $md += "  - ``$($f.FullName.Replace($Root, '.'))``"
    }
    if ($r.Arquivos -gt 30) { $md += "  - ... (+$($r.Arquivos - 30) arquivos)" }
  }
  $md += ""
}

$md += "## Observacoes"
$md += ""
$md += "- **Cabesp:** portal limita historico a ~3 meses (mai-jul/2026 configurado)."
$md += "- **Plano_Medico_INB:** download via API (PDF); analise de conta exige protocolo por competencia."
$md += "- **Cassi:** apenas Santa-Casa-Cruzeiro na fila (demais logins ignorados)."
$md += "- Logs individuais em ``logs-cruzeiro/{convenio}.log``."
$md += ""

$lines += ""
$lines += "Relatorio salvo em:"
$lines += "  $OutTxt"
$lines += "  $OutMd"

New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$lines -join "`n" | Set-Content $OutTxt -Encoding UTF8
$md -join "`n" | Set-Content $OutMd -Encoding UTF8

Write-Host ($lines -join "`n")
