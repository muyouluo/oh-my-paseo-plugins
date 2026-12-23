# Install a reviewed local copy on the current user's official Paseo daemon.
[CmdletBinding()]
param([string]$ProfileDir = (Join-Path $env:USERPROFILE '.paseo'))

$ErrorActionPreference = 'Stop'
$ProfileDir = (Resolve-Path -LiteralPath $ProfileDir).Path
$app = Join-Path $env:LOCALAPPDATA 'Programs\Paseo'
$cli = Join-Path $app 'resources\bin\paseo.cmd'
$instance = Get-Content -LiteralPath (Join-Path $ProfileDir 'paseo.pid') -Raw -Encoding UTF8 | ConvertFrom-Json
$exe = (Get-Process -Id $instance.pid -ErrorAction Stop).Path
if ($exe -ne (Join-Path $app 'Paseo.exe') -or $instance.listen -notmatch '^127\.0\.0\.1:\d+$') {
    throw 'Start the installed Paseo desktop app with a local listener first.'
}

function Invoke-LocalPaseoCommand([string[]]$CommandArguments) {
    $raw = & $cli @CommandArguments --home $ProfileDir --json | Out-String
    if ($LASTEXITCODE -ne 0) { throw "Paseo command failed: $($CommandArguments[0])" }
    return ($raw | ConvertFrom-Json)
}

$live = Invoke-LocalPaseoCommand @('daemon', 'status')
if ($live.connectedDaemon -ne 'reachable' -or !$instance.serverId -or $live.serverId -ne $instance.serverId) {
    throw 'Cannot verify the local daemon.'
}
$config = Get-Content -LiteralPath (Join-Path $ProfileDir 'config.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if ($config.plugins.'private-relay' -or (Test-Path -LiteralPath (Join-Path $ProfileDir 'private-relay.json'))) {
    throw 'Existing installation or binding preserved. Review Settings > Plugins.'
}
if ($config.daemon.relay.endpoint -and $config.daemon.relay.endpoint -ne 'relay.paseo.sh:443') {
    throw 'A custom relay already exists. Existing settings were preserved.'
}
if ($config.pluginsEnabled -ne $true) {
    throw 'Review installed plugins and enable plugin support in Settings > Plugins first.'
}
$source = Join-Path (Split-Path -Parent $PSScriptRoot) 'plugin'
$manifest = Get-Content -LiteralPath (Join-Path $source 'paseo-plugin.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if ($manifest.id -ne 'private-relay') { throw 'Wrong plugin ID.' }
$target = Join-Path $ProfileDir 'local-plugins\private-relay'
if (Test-Path -LiteralPath $target) { throw "Existing folder preserved: $target" }
Write-Host "Install local plugin from $source on $ProfileDir"
Write-Host 'Only proceed if you trust this code. It can change your relay settings.'
if ((Read-Host 'Type YES to install') -cne 'YES') { throw 'Cancelled. No changes made.' }
[void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target))
Copy-Item -LiteralPath $source -Destination $target -Recurse -ErrorAction Stop
$null = Invoke-LocalPaseoCommand @('plugin', 'install', $target)
$status = Invoke-LocalPaseoCommand @('plugin', 'ls', 'private-relay')
if ($status.status -ne 'running') { throw 'Check the plugin logs in Settings > Plugins.' }
Write-Host 'Installed. Set a host password in Settings > Devices before joining a relay.'
