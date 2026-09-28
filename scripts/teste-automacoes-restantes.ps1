# Testa automacoes NAO cobertas pelo teste-convenios-download.ps1 (login smoke test)
# Uso: powershell -File scripts/teste-automacoes-restantes.ps1
param(
  [string[]]$Only = @()
)
$ErrorActionPreference = 'Continue'
$Root = Split-Path -Parent $PSScriptRoot
node (Join-Path $PSScriptRoot 'limpar-logs.js')
$LogDir = Join-Path $Root 'logs-teste-automacoes'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

$env:HEADLESS = 'true'
$env:NODE_ENV = 'production'
$env:LOGIN_MAX_ATTEMPTS = '1'

function Get-AmilDir {
  Get-ChildItem $Root -Directory | Where-Object { $_.Name -like 'Amil-Automa*' } | Select-Object -First 1 -ExpandProperty FullName
}

function Invoke-SmokeTest {
  param(
    [string]$Name,
    [string]$WorkDir,
    [string]$Command,
    [hashtable]$EnvExtra = @{},
    [int]$TimeoutSec = 300
  )

  if ($Only.Count -gt 0 -and ($Only -notcontains $Name)) { return $null }

  $log = Join-Path $LogDir "$Name.log"
  $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  "========== [$ts] INICIO $Name ==========" | Out-File $log -Encoding UTF8

  if (-not (Test-Path $WorkDir)) {
    return [PSCustomObject]@{ Automacao = $Name; Status = 'PULADO'; Detalhe = 'Pasta nao encontrada'; ExitCode = 99 }
  }

  Push-Location $WorkDir
  try {
    foreach ($k in $EnvExtra.Keys) { Set-Item -Path "env:$k" -Value $EnvExtra[$k] }

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'cmd.exe'
    $psi.Arguments = "/c $Command"
    $psi.WorkingDirectory = $WorkDir
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true

    $proc = New-Object System.Diagnostics.Process
    $proc.StartInfo = $psi
    [void]$proc.Start()
    $finished = $proc.WaitForExit($TimeoutSec * 1000)
    $stdout = $proc.StandardOutput.ReadToEnd()
    $stderr = $proc.StandardError.ReadToEnd()
    if (-not $finished) {
      try { $proc.Kill() } catch {}
      $code = 124
      @($stdout, $stderr, "TIMEOUT apos ${TimeoutSec}s") | Out-File $log -Append -Encoding UTF8
    } else {
      $code = $proc.ExitCode
      @($stdout, $stderr) | Out-File $log -Append -Encoding UTF8
    }
  } finally { Pop-Location }

  $logText = Get-Content $log -Raw -ErrorAction SilentlyContinue
  $status = 'FALHA'
  $detalhe = ''

  if ($logText -match '(?i)(Executable doesn''t exist|browserType\.launch|playwright install)') {
    $detalhe = 'Playwright/Chromium indisponivel'
  }
  elseif ($logText -match '(?i)(TIMEOUT apos|TIMEOUT$)') {
    $detalhe = "Timeout ${TimeoutSec}s (pode ter logado - ver log)"
    if ($logText -match '(?i)(Login concluido|Login OK|logado com sucesso|LOGIN OK|Already logged in|OK\|)') {
      $status = 'OK'
      $detalhe = 'Login detectado antes do timeout'
    }
  }
  elseif ($logText -match '(?i)(login falhou|falha no login|senha incorreta|credenciais? invalid|Login rejeitado|nao autentic|formulario de login|permanece em /login|FAIL\|)') {
    $detalhe = 'Falha de login/credencial'
  }
  elseif ($logText -match '(?i)(Login concluido|Login OK|logado com sucesso|LOGIN OK\? true|Already logged in|Login aparentemente OK|OK\|[^|]+\|)') {
    $status = 'OK'
    $detalhe = 'Login confirmado'
  }
  elseif ($code -eq 0 -and $logText -match '(?i)(sucesso|concluido|demonstrativo|download|processando)') {
    $status = 'OK'
    $detalhe = 'Execucao concluiu (exit 0)'
  }
  elseif ($code -ne 0) {
    $detalhe = "Exit code $code"
  }
  else {
    $detalhe = 'Resultado inconclusivo - ver log'
  }

  $ts2 = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  "`n========== [$ts2] FIM $Name status=$status exit=$code ==========" | Add-Content $log -Encoding UTF8

  [PSCustomObject]@{
    Automacao = $Name
    Status = $status
    Detalhe = $detalhe
    ExitCode = $code
  }
}

$amilDir = Get-AmilDir
$pbCred = Join-Path $Root 'Pronto Baby\credenciais'
$tests = @()

# --- Pronto Baby: nao testados ou falharam antes ---
if ($amilDir) {
  $amilClinics = Join-Path $pbCred 'Amil-Automação\clinics.local.json'
  if (Test-Path $amilClinics) {
    $tests += @{
      Name = 'Amil-PB'
      Dir = $amilDir
      Cmd = "node src/runProntoBaby.js PB 07/2026"
      Env = @{ CLINICS_FILE = $amilClinics; WINDOW_MODE = 'headless' }
      Timeout = 420
    }
  }
}

$tests += @(
  @{
    Name = 'Mediservice-IEP'
    Dir = 'Mediservice-Recebimento'
    Cmd = 'npm run dev -- --login --company=iep'
    Env = @{ COMPANIES_FILE = (Join-Path $pbCred 'Mediservice-Recebimento\companies.local.json'); HEADLESS = 'true' }
    Timeout = 180
  },
  @{
    Name = 'Mediservice-PB'
    Dir = 'Mediservice-Recebimento'
    Cmd = 'npm run dev -- --login --company=pb'
    Env = @{ COMPANIES_FILE = (Join-Path $pbCred 'Mediservice-Recebimento\companies.local.json'); HEADLESS = 'true' }
    Timeout = 180
  },
  @{
    Name = 'PortoSeguro-PB'
    Dir = 'PortoSeguro-Recebimento'
    Cmd = 'npm run dev -- --company=pb'
    Env = @{
      PERIODO_INICIAL = '07/2026'; PERIODO_FINAL = '07/2026'
      COMPANIES_FILE = (Join-Path $pbCred 'PortoSeguro-Recebimento\companies.local.json')
      DOWNLOADS_DIR = (Join-Path $Root 'teste-downloads\PortoSeguro-retry')
    }
    Timeout = 300
  },
  @{
    Name = 'Assim-unidades'
    Dir = 'Assim-Recebimento'
    Cmd = 'npx tsx src/scripts/testProntoBabyLogin.ts'
    Env = @{ COMPANIES_FILE = (Join-Path $pbCred 'Assim-Recebimento\companies.local.json') }
    Timeout = 240
  }
)

# --- Outras clinicas / convenios ---
$tests += @(
  @{ Name = 'Santa-Casa-SJC'; Dir = 'Santa-Casa-SJC'; Cmd = 'npm run test:login'; Env = @{}; Timeout = 300 },
  @{ Name = 'Sagrada-Familia'; Dir = 'Sagrada-Familia'; Cmd = 'npm run test:login'; Env = @{}; Timeout = 300 },
  @{ Name = 'Portal-Cas'; Dir = 'Portal-Cas'; Cmd = 'npx tsx src/scripts/testarLogin.ts'; Env = @{}; Timeout = 180 },
  @{ Name = 'gama-bot'; Dir = 'gama-bot'; Cmd = 'npm run dev'; Env = @{ COMPANIES_FILE = 'companies.local.json'; DATE_INITIAL = '07/2026'; DATE_FINAL = '07/2026' }; Timeout = 300 },
  @{ Name = 'Cabesp'; Dir = 'Cabesp'; Cmd = 'npm run dev'; Env = @{}; Timeout = 300 },
  @{ Name = 'Funcesp-Vivest'; Dir = 'Funcesp-Vivest'; Cmd = 'npm run dev'; Env = @{}; Timeout = 300 },
  @{ Name = 'Orizon-Faturamento'; Dir = 'Orizon-Faturamento'; Cmd = 'npm run dev -- --company=pb'; Env = @{}; Timeout = 300 },
  @{ Name = 'IAMSPE'; Dir = 'IAMSPE-Recebimento'; Cmd = 'npm start'; Env = @{}; Timeout = 300 },
  @{ Name = 'Amil_Faturamentos'; Dir = 'Amil_Faturamentos'; Cmd = 'npm run dev'; Env = @{ WINDOW_MODE = 'headless' }; Timeout = 300 },
  @{ Name = 'Hapvida'; Dir = 'Hapvida'; Cmd = 'npm start'; Env = @{}; Timeout = 300 },
  @{ Name = 'Hapvida_GNDI'; Dir = 'Hapvida_GNDI'; Cmd = 'npm start'; Env = @{}; Timeout = 300 },
  @{ Name = 'Caberj'; Dir = 'Caberj'; Cmd = 'npm start'; Env = @{}; Timeout = 300 },
  @{ Name = 'Camperj'; Dir = 'Camperj'; Cmd = 'npm start'; Env = @{}; Timeout = 300 },
  @{ Name = 'Economus'; Dir = 'Economus'; Cmd = 'npm start'; Env = @{ HEADLESS = 'true' }; Timeout = 300 },
  @{ Name = 'IntegralSaude'; Dir = 'IntegralSaude'; Cmd = 'npm start'; Env = @{}; Timeout = 300 },
  @{ Name = 'Petrobras-Pagamento'; Dir = 'Petrobras-Pagamento'; Cmd = 'npm start'; Env = @{}; Timeout = 300 },
  @{ Name = 'Plano_Medico_INB'; Dir = 'Plano_Medico_INB'; Cmd = 'npm run dev'; Env = @{}; Timeout = 300 },
  @{ Name = 'Policlin'; Dir = 'Policlin'; Cmd = 'npm start'; Env = @{}; Timeout = 300 },
  @{ Name = 'RealGrandeza'; Dir = 'RealGrandeza'; Cmd = 'npm start'; Env = @{}; Timeout = 300 },
  @{ Name = 'SaoFranciscoVida'; Dir = 'SaoFranciscoVida'; Cmd = 'npm start'; Env = @{}; Timeout = 300 },
  @{ Name = 'Silvestre-Faturamento'; Dir = 'Silvestre-Faturamento'; Cmd = 'npm start'; Env = @{ SILVESTRE_HEADLESS = 'true' }; Timeout = 300 },
  @{ Name = 'TOTVS-Faturamento'; Dir = 'TOTVS-Faturamento'; Cmd = 'npm start'; Env = @{}; Timeout = 300 },
  @{ Name = 'Unafisco'; Dir = 'Unafisco'; Cmd = 'npm start'; Env = @{}; Timeout = 300 },
  @{ Name = 'Unimed-Demonstrativo'; Dir = 'Unimed-Demonstrativo'; Cmd = 'npm start'; Env = @{}; Timeout = 300 },
  @{ Name = 'Unimed-SJC'; Dir = 'Unimed-SJC'; Cmd = 'npm start'; Env = @{}; Timeout = 300 },
  @{ Name = 'UnimedFluminense'; Dir = 'UnimedFluminense'; Cmd = 'npm start'; Env = @{}; Timeout = 300 },
  @{ Name = 'Assefaz'; Dir = 'Assefaz'; Cmd = 'npm start'; Env = @{}; Timeout = 300 },
  @{ Name = 'Feegow-Faturamento'; Dir = 'Feegow-Faturamento'; Cmd = '.venv\Scripts\python.exe feegow_bot.py'; Env = @{}; Timeout = 300 },
  @{ Name = 'Feegow-GuiaLote'; Dir = 'Feegow-GuiaLote'; Cmd = '.venv\Scripts\python.exe bot_guias.py'; Env = @{}; Timeout = 300 }
)

# Playwright nos projetos TS que usam
$pwDirs = @('Mediservice-Recebimento','PortoSeguro-Recebimento','Santa-Casa-SJC','Sagrada-Familia','Portal-Cas','Cabesp','Funcesp-Vivest','Orizon-Faturamento','gama-bot','Plano_Medico_INB')
foreach ($d in $pwDirs) {
  $p = Join-Path $Root $d
  if ((Test-Path $p) -and (Test-Path (Join-Path $p 'package.json'))) {
    Push-Location $p; npx playwright install chromium 2>&1 | Out-Null; Pop-Location
  }
}

$results = @()
Write-Host "=== Testando automacoes restantes ($($tests.Count) itens) ===`n"
foreach ($t in $tests) {
  Write-Host ">>> $($t.Name) ..."
  $workDir = if ($t.Dir -match '^[A-Z]:\\') { $t.Dir } else { Join-Path $Root $t.Dir }
  $r = Invoke-SmokeTest -Name $t.Name -WorkDir $workDir -Command $t.Cmd -EnvExtra $t.Env -TimeoutSec $t.Timeout
  if ($r) {
    $results += $r
    Write-Host "    $($r.Status) - $($r.Detalhe)"
  }
}

$reportPath = Join-Path $LogDir 'relatorio.json'
@{
  geradoEm = (Get-Date -Format 'o')
  jaTestadosAntes = @('Assim-PB','Bradesco','Cassi','Klini','LeveSaude','Sulamerica','RecebimentoPorto')
  resultados = $results
} | ConvertTo-Json -Depth 5 | Set-Content $reportPath -Encoding UTF8

$results | Format-Table -AutoSize
Write-Host "`nRelatorio: $reportPath"
Write-Host "Logs: $LogDir"
