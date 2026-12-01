# Starts AI HUMAN (website + server) at http://localhost:4000
$root = $PSScriptRoot
if (-not (Test-Path "$root\frontend\dist\index.html")) { Write-Host 'Run setup-windows.ps1 first.' -ForegroundColor Yellow; exit 1 }
Start-Process 'http://localhost:4000'
npm --prefix "$root\backend" start
