$ErrorActionPreference = 'Stop'
$operation = $args[0]
$forwarded = @($args | Select-Object -Skip 1)
if ($operation -notin @('dev', 'build')) {
    [Console]::Error.WriteLine('Usage: scripts/tauri.ps1 <dev|build> [tauri arguments]')
    exit 2
}

$tools = @{
    node = 'Install Node.js 24 LTS, then restart your terminal.'
    pnpm = 'Install the pnpm version declared in package.json.'
    rustc = 'Install Rust stable with rustup from https://rustup.rs/.'
    cargo = 'Install Rust stable with rustup from https://rustup.rs/.'
}
foreach ($tool in $tools.Keys) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        [Console]::Error.WriteLine("$tool is required. $($tools[$tool])")
        exit 127
    }
}

Push-Location (Join-Path $PSScriptRoot '..')
try {
    if (-not (Test-Path -LiteralPath 'node_modules/@tauri-apps/cli/package.json')) {
        [Console]::Error.WriteLine('Run pnpm install --frozen-lockfile before starting Tauri.')
        exit 1
    }
    pnpm tauri $operation @forwarded
    exit $LASTEXITCODE
} finally {
    Pop-Location
}
