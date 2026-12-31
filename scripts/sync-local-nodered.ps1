<#
.SYNOPSIS
  Instant Zero-Cache Auto-Sync bridge for TFG Vietnam Node-RED PMS (http://127.0.0.1:1880).
  - Polls GitHub refs every 5s with 0s cache lag (no 5-minute CDN delay).
  - Auto-updates your Node-RED tab in-place and auto-refreshes open /pms browser tabs without F5.
.EXAMPLE
  $env:PMS_WATCH="1"; irm https://raw.githubusercontent.com/tranbqocuoq/node-red-pms-automation/main/scripts/sync-local-nodered.ps1 | iex
#>
$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$repo = if ($env:PMS_REPO) { $env:PMS_REPO } else { "tranbqocuoq/node-red-pms-automation" }
$branch = if ($env:PMS_BRANCH) { $env:PMS_BRANCH } else { "main" }
$nrUrl = if ($env:NR_URL) { $env:NR_URL.TrimEnd("/") } else { "http://127.0.0.1:1880" }
$watchMode = ($env:PMS_WATCH -eq "1") -or ($args -contains "--watch")
$tmpScript = Join-Path ([System.IO.Path]::GetTempPath()) "sync-local-nodered.js"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Khong tim thay Node.js tren PATH. Hay chay lenh nay tren may dang chay Node-RED."
}

Write-Host "1/2 Dang kiem tra phien ban moi nhat tren GitHub (0s cache)..." -ForegroundColor Cyan
$wc = New-Object System.Net.WebClient
$wc.Encoding = [System.Text.Encoding]::UTF8
$wc.Headers.Add("User-Agent", "git/2.40.0")
$refsText = $wc.DownloadString("https://github.com/" + $repo + ".git/info/refs?service=git-upload-pack")
$refMatch = [regex]::Match($refsText, "([0-9a-f]{40})\s+refs/heads/" + [regex]::Escape($branch) + "\b")
$sha = if ($refMatch.Success) { $refMatch.Groups[1].Value } else { $branch }

$downloadUrl = "https://raw.githubusercontent.com/" + $repo + "/" + $sha + "/scripts/sync-local-nodered.js"
$wc2 = New-Object System.Net.WebClient
$wc2.Encoding = [System.Text.Encoding]::UTF8
$wc2.DownloadFile($downloadUrl, $tmpScript)

$env:NR_URL = $nrUrl
$env:PMS_REPO = $repo
$env:PMS_BRANCH = $branch
$pmsUrl = $nrUrl + "/pms"

try {
  Write-Host ("2/2 Dang dong bo ban " + $sha.Substring(0, [Math]::Min(7, $sha.Length)) + " vao " + $nrUrl + " ...") -ForegroundColor Cyan
  $prevWatch = $env:PMS_WATCH
  $env:PMS_WATCH = "0"
  & node $tmpScript
  $exitCode = $LASTEXITCODE
  $env:PMS_WATCH = $prevWatch

  if ($exitCode -ne 0) {
    Write-Host ""
    Write-Host ("Loi ket noi " + $nrUrl + ". Hay dam bao Node-RED dang chay (hoac dat bien NR_TOKEN neu bat adminAuth).") -ForegroundColor Red
    throw ("PMS sync failed with exit code " + $exitCode)
  }

  Write-Host ""
  Write-Host ("THANH CONG! Giao dien SCADA: " + $pmsUrl) -ForegroundColor Green

  if (-not ($args -contains "--no-browser")) {
    Start-Process $pmsUrl
  }

  if ($watchMode) {
    Write-Host ""
    Write-Host "CHE DO TU DONG DONG BO TUC THI (5 giay/lan, 0s cache, tu reload /pms khong can F5) dang chay..." -ForegroundColor Cyan
    Write-Host "Giu cua so nay thu nho; nhan Ctrl+C bat cu luc nao de dung." -ForegroundColor Gray
    $env:PMS_WATCH = "1"
    & node $tmpScript --watch
  }
} finally {
  Remove-Item -Path $tmpScript -Force -ErrorAction SilentlyContinue
}
