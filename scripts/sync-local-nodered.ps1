<#
.SYNOPSIS
  1-Click link & deploy Node-RED PMS Automation from GitHub into your running local Node-RED (http://127.0.0.1:1880).
.EXAMPLE
  irm "https://raw.githubusercontent.com/tranbqocuoq/node-red-pms-automation/main/scripts/sync-local-nodered.ps1?v=2" | iex
  $env:PMS_WATCH="1"; irm "https://raw.githubusercontent.com/tranbqocuoq/node-red-pms-automation/main/scripts/sync-local-nodered.ps1?v=2" | iex
#>
$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$nrUrl = if ($env:NR_URL) { $env:NR_URL.TrimEnd("/") } else { "http://127.0.0.1:1880" }
$watchMode = ($env:PMS_WATCH -eq "1") -or ($args -contains "--watch")
$scriptUrl = "https://raw.githubusercontent.com/tranbqocuoq/node-red-pms-automation/main/scripts/sync-local-nodered.js"
$tmpScript = Join-Path ([System.IO.Path]::GetTempPath()) "sync-local-nodered.js"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Khong tim thay Node.js tren PATH. Hay chay lenh nay tren may dang chay Node-RED."
}

Write-Host "1/2 Dang tai cau ket noi PMS tu GitHub..." -ForegroundColor Cyan
$ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$downloadUrl = $scriptUrl + "?t=" + $ts
$wc = New-Object System.Net.WebClient
$wc.Encoding = [System.Text.Encoding]::UTF8
$wc.DownloadFile($downloadUrl, $tmpScript)

$env:NR_URL = $nrUrl
$pmsUrl = $nrUrl + "/pms"

try {
  Write-Host ("2/2 Dang nap tab 'PMS Automation (Standalone)' vao " + $nrUrl + " ...") -ForegroundColor Cyan
  $prevWatch = $env:PMS_WATCH
  $env:PMS_WATCH = "0"
  & node $tmpScript
  $exitCode = $LASTEXITCODE
  $env:PMS_WATCH = $prevWatch

  if ($exitCode -ne 0) {
    Write-Host ""
    Write-Host ("Loi ket noi " + $nrUrl + ". Hay dam bao Node-RED dang chay (hoac dat bien moi truong NR_TOKEN neu da bat mat khau adminAuth).") -ForegroundColor Red
    throw ("PMS sync failed with exit code " + $exitCode)
  }

  Write-Host ""
  Write-Host ("THANH CONG! Hay nhan F5 tren tab Node-RED (" + $nrUrl + ") de thay tab PMS moi.") -ForegroundColor Green
  Write-Host ("Dang mo giao dien SCADA HMI: " + $pmsUrl) -ForegroundColor Yellow

  if (-not ($args -contains "--no-browser")) {
    Start-Process $pmsUrl
  }

  if ($watchMode) {
    Write-Host ""
    Write-Host "Che do tu dong dong bo (Watch) dang bat - tu dong cap nhat moi 15 giay khi co thay doi tren GitHub (Ctrl+C de dung)." -ForegroundColor Cyan
    $env:PMS_WATCH = "1"
    & node $tmpScript --watch
  }
} finally {
  Remove-Item -Path $tmpScript -Force -ErrorAction SilentlyContinue
}
