# Build do executável Windows (.exe) com Tauri v2 usando a toolchain GNU (MinGW-w64).
#
# Usado quando o Microsoft Visual C++ Build Tools (MSVC) não está disponível
# (por exemplo, sem permissões de administrador para instalar o VS Build Tools).
#
# Uso:
#   powershell -ExecutionPolicy Bypass -File scripts/build-exe.ps1

$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $projectRoot

function Find-MinGW {
  $candidates = @()

  # 1. Candidatos comuns de instalação
  $candidates += @(
    'C:\mingw64\bin',
    'C:\msys64\mingw64\bin',
    'C:\Program Files\mingw64\bin',
    'C:\Program Files (x86)\mingw64\bin'
  )

  # 2. Pacotes instalados via winget (WinLibs)
  $wingetPackages = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages'
  if (Test-Path $wingetPackages) {
    Get-ChildItem $wingetPackages -Directory -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -match 'WinLibs|mingw|Mingw' } |
      ForEach-Object {
        Get-ChildItem $_.FullName -Directory -Recurse -Depth 3 -ErrorAction SilentlyContinue |
          Where-Object { $_.Name -eq 'bin' -and (Test-Path (Join-Path $_.FullName 'gcc.exe')) } |
          ForEach-Object { $candidates += $_.FullName }
      }
  }

  # 3. gcc já no PATH
  $gcc = Get-Command gcc.exe -ErrorAction SilentlyContinue
  if ($gcc) { $candidates += (Split-Path -Parent $gcc.Source) }

  foreach ($dir in $candidates) {
    if ($dir -and (Test-Path (Join-Path $dir 'gcc.exe'))) {
      return (Resolve-Path $dir).Path
    }
  }

  return $null
}

$mingwBin = Find-MinGW
if (-not $mingwBin) {
  Write-Error @"
MinGW-w64 (gcc) não encontrado.

Instala sem precisar de administrador:
  winget install --id BrechtSanders.WinLibs.POSIX.UCRT -e --source winget

Ou instala o Visual Studio C++ Build Tools (requer administrador) e usa:
  npm run desktop:build
"@
}

Write-Host "MinGW encontrado em: $mingwBin" -ForegroundColor Green
$env:PATH = "$mingwBin;$env:PATH"

# O rustup instala os binários em ~/.cargo/bin
$cargoBin = Join-Path $env:USERPROFILE '.cargo\bin'
if (Test-Path $cargoBin) { $env:PATH = "$cargoBin;$env:PATH" }

# Garante que a toolchain GNU (host + target) está instalada.
# É necessário o host GNU porque os build scripts/proc-macros também são
# compilados para o host; com host MSVC seria exigido o link.exe da Microsoft.
$rustup = Join-Path $cargoBin 'rustup.exe'
$gnuToolchain = 'stable-x86_64-pc-windows-gnu'
if (Test-Path $rustup) {
  $installed = & $rustup toolchain list
  if ($installed -notmatch [regex]::Escape($gnuToolchain)) {
    Write-Host "A instalar a toolchain $gnuToolchain..." -ForegroundColor Cyan
    & $rustup toolchain install $gnuToolchain --profile minimal | Out-Host
  }
}
$env:RUSTUP_TOOLCHAIN = $gnuToolchain

# As atualizações automáticas exigem artefactos assinados (createUpdaterArtifacts).
if (-not $env:TAURI_SIGNING_PRIVATE_KEY) {
  Write-Host "TAURI_SIGNING_PRIVATE_KEY não está definida: o build falhará ao assinar a atualização." -ForegroundColor Yellow
  Write-Host "  `$env:TAURI_SIGNING_PRIVATE_KEY = ""$env:USERPROFILE\.tauri\kima-rh.key""" -ForegroundColor Yellow
}

Write-Host "A compilar o executável (target x86_64-pc-windows-gnu)..." -ForegroundColor Cyan
& npx tauri build --target x86_64-pc-windows-gnu
if ($LASTEXITCODE -ne 0) {
  Write-Error "Build falhou com código $LASTEXITCODE."
}

Write-Host ""
Write-Host "Build concluído." -ForegroundColor Green
Write-Host "Executável: src-tauri\target\x86_64-pc-windows-gnu\release\kima-rh.exe"
Write-Host "Instalador: src-tauri\target\x86_64-pc-windows-gnu\release\bundle\nsis\"
