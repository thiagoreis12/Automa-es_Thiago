# Verifica arquivos staged no Git antes de commit/push.
# Uso manual:  powershell -File scripts/check-secrets.ps1
# Hook:       instalado via scripts/install-git-hooks.ps1

$ErrorActionPreference = 'Stop'

function Write-Block {
    param([string[]]$Lines)
    Write-Host ''
    Write-Host '========================================' -ForegroundColor Red
    Write-Host ' COMMIT BLOQUEADO - arquivo sensivel' -ForegroundColor Red
    Write-Host '========================================' -ForegroundColor Red
    foreach ($line in $Lines) {
        Write-Host $line -ForegroundColor Yellow
    }
    Write-Host ''
    Write-Host 'Remova do stage:  git reset HEAD -- <arquivo>' -ForegroundColor Gray
    Write-Host 'Ou corrija o .gitignore se for falso positivo.' -ForegroundColor Gray
    Write-Host ''
    exit 1
}

$root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path -LiteralPath (Join-Path $root '.git'))) {
    Write-Host 'Nao e um repositorio Git.' -ForegroundColor Red
    exit 1
}

# Nao muda diretorio - evita problemas com acentos no caminho do repo.
# $root e usado apenas para Join-Path nos arquivos verificados.
$staged = @(git -C $root diff --cached --name-only --diff-filter=ACM 2>$null)
if ($staged.Count -eq 0) {
    Write-Host 'Nenhum arquivo staged - OK.' -ForegroundColor Green
    exit 0
}

$blocked = [System.Collections.Generic.List[string]]::new()

function Test-IsSafeExample {
    param([string]$Path)
    $name = Split-Path -Leaf $Path
    if ($name -match '\.example\.') { return $true }
    if ($name -match '\.local\.example\.json$') { return $true }
    if ($name -eq '.env.example') { return $true }
    return $false
}

function Test-IsSensitivePath {
    param([string]$RelPath)

    if (Test-IsSafeExample $RelPath) { return $false }

    $normalized = ($RelPath -replace '\\', '/').TrimStart('./')

    $rules = @(
        @{ Label = '.env com credenciais'; Pattern = '(^|/)\.env(\.|$)' },
        @{ Label = 'credenciais locais'; Pattern = '(^|/)companies\.local\.json$' },
        @{ Label = 'config local'; Pattern = '(^|/)config\.local\.[^/]+\.json$' },
        @{ Label = 'config local (clinicas)'; Pattern = '(^|/)config/clinics\.[^/]+\.local\.json$' },
        @{ Label = 'arquivo *.local.json'; Pattern = '(^|/)[^/]+\.local\.json$' },
        @{ Label = 'sessao autenticada'; Pattern = '(^|/)\.session[^/]*\.json$' },
        @{ Label = 'storage de sessao'; Pattern = '(^|/)storage/' },
        @{ Label = 'downloads (dados baixados)'; Pattern = '(^|/)downloads/' },
        @{ Label = 'logs'; Pattern = '(^|/)logs/' },
        @{ Label = 'debug'; Pattern = '(^|/)debug/' },
        @{ Label = 'screenshots'; Pattern = '(^|/)screenshots/' },
        @{ Label = 'dados Pronto Baby'; Pattern = '(^|/)Pronto Baby/' },
        @{ Label = 'perfil de navegador'; Pattern = '(^|/)perfil-navegador/' },
        @{ Label = 'codigo OTP'; Pattern = '(^|/)codigo\.txt$' },
        @{ Label = 'historico Claude/Cursor'; Pattern = '(^|/)\.claude/' },
        @{ Label = 'chave/certificado'; Pattern = '\.(pem|key|p12|pfx)$' },
        @{ Label = 'log de execucao'; Pattern = '(^|/)log_[^/]+\.txt$' }
    )

    foreach ($rule in $rules) {
        if ($normalized -match $rule.Pattern) {
            return $rule.Label
        }
    }

    return $null
}

$contentPatterns = @(
    @{ Label = 'senha hardcoded'; Pattern = '(?i)(password|senha)\s*[:=]\s*[''"][^''"]{4,}[''"]' },
    @{ Label = 'token/API key hardcoded'; Pattern = '(?i)(api[_-]?key|secret|token)\s*[:=]\s*[''"][^''"]{8,}[''"]' },
    @{ Label = 'Bearer token'; Pattern = '(?i)Bearer\s+[A-Za-z0-9_\-\.]{20,}' }
)

foreach ($file in $staged) {
    $reason = Test-IsSensitivePath $file
    if ($reason) {
        $blocked.Add("  [$reason]  $file")
        continue
    }

    if (Test-IsSafeExample $file) { continue }

    $norm = ($file -replace '\\', '/')
    if ($norm -match '/__tests__/|/tests/|\.test\.(ts|js)$|\.spec\.(ts|js)$') { continue }

    $full = Join-Path $root $file
    if (-not (Test-Path -LiteralPath $full -PathType Leaf)) { continue }

    $ext = [System.IO.Path]::GetExtension($file).ToLowerInvariant()
    $textExts = @('.js', '.ts', '.py', '.json', '.env', '.md', '.txt', '.yaml', '.yml', '.bat', '.sh')
    if ($textExts -notcontains $ext) { continue }

    try {
        $content = Get-Content -LiteralPath $full -Raw -ErrorAction Stop
    } catch {
        continue
    }

    foreach ($cp in $contentPatterns) {
        if ($content -match $cp.Pattern) {
            $blocked.Add("  [$($cp.Label)]  $file")
            break
        }
    }
}

if ($blocked.Count -gt 0) {
    Write-Block @(
        'Os arquivos abaixo NAO devem ir para o Git:'
        ''
    ) + $blocked
}

Write-Host ('Verificacao OK - ' + $staged.Count + ' arquivo(s) staged.') -ForegroundColor Green
exit 0
