<#
.SYNOPSIS
  1-Click link & deploy Node-RED PMS Automation from GitHub into your running local Node-RED (http://127.0.0.1:1880).
.EXAMPLE
  irm https://raw.githubusercontent.com/tranbqocuoq/node-red-pms-automation/main/scripts/sync-local-nodered.ps1 | iex
#>
$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$nrUrl = if ($env:NR_URL) { $env:NR_URL.TrimEnd("/") } else { "http://127.0.0.1:1880" }
$scriptUrl = "https://raw.githubusercontent.com/tranbqocuoq/node-red-pms-automation/main/scripts/sync-local-nodered.js"
$tmpScript = Join-Path ([System.IO.Path]::GetTempPath()) "sync-local-nodered.js"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node.js not found on PATH. Please run this inside the terminal where Node-RED is installed."
}

Write-Host "Downloading Node-RED PMS sync bridge from GitHub..." -ForegroundColor Cyan
$wc = New-Object System.Net.WebClient
$wc.Encoding = [System.Text.Encoding]::UTF8
$wc.DownloadFile("$scriptUrl?t=$([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())", $tmpScript)

$env:NR_URL = $nrUrl
& node $tmpScript @args
$exitCode = $LASTEXITCODE
Remove-Item -Path $tmpScript -Force -ErrorAction SilentlyContinue

if ($exitCode -ne 0) {
  throw "PMS sync failed with exit code $exitCode"
}

if (-not ($args -contains "--no-browser")) {
  Start-Process "$nrUrl/pms"
}
