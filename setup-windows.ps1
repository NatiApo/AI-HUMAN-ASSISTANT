# AI HUMAN - one-time setup on Windows.   Run:  powershell -ExecutionPolicy Bypass -File .\setup-windows.ps1
$ErrorActionPreference = 'Stop'
function New-Secret { $b = New-Object byte[] 48; $r = New-Object Security.Cryptography.RNGCryptoServiceProvider; $r.GetBytes($b); -join ($b | ForEach-Object { $_.ToString('x2') }) }
function New-Secret { $b = New-Object byte[] 48; $r = New-Object Security.Cryptography.RNGCryptoServiceProvider; $r.GetBytes($b); -join ($b | ForEach-Object { $_.ToString('x2') }) }
$root = $PSScriptRoot
function Say($m, $c = 'Cyan') { Write-Host $m -ForegroundColor $c }

foreach ($c in 'node', 'npm') { if (-not (Get-Command $c -ErrorAction SilentlyContinue)) { throw "$c was not found. Install Node.js 22 LTS from https://nodejs.org and open a NEW PowerShell window." } }
$v = [version]((node -v).TrimStart('v'))
if ($v -lt [version]'22.13.0') { throw "Node.js $v is too old. Install Node.js 22.13 or newer from https://nodejs.org (the current LTS is fine)." }
Say "Node.js $v OK"

$envFile = "$root\backend\.env"
if (-not (Test-Path $envFile)) {
  $secret = New-Secret
  (Get-Content "$root\backend\.env.example" -Raw).Replace('change_this_to_a_long_random_value', $secret) | Set-Content $envFile -Encoding UTF8
  Say 'Created backend\.env with a new secret key.' 'Green'
} else {
  Say 'backend\.env already exists, keeping it.'
  $raw = Get-Content $envFile -Raw
  if ($raw -match 'JWT_SECRET=change_this\S*') {
    $secret = New-Secret
    ($raw -replace 'JWT_SECRET=change_this\S*', "JWT_SECRET=$secret") | Set-Content $envFile -Encoding UTF8
    Say 'Replaced the example JWT_SECRET with a new secret key.' 'Green'
  }
}

Say 'Installing backend packages...';  npm --prefix "$root\backend" install
Say 'Installing frontend packages...'; npm --prefix "$root\frontend" install --include=dev

$txt = Get-Content $envFile -Raw
if ($txt -match 'YOUR_TIDB_HOST' -or $txt -match 'YOUR_TIDB_PASSWORD') {
  Say "`nNEXT: open backend\.env in Notepad and fill in your TiDB values (DB_HOST, DB_USER, DB_PASSWORD) and your AI key (ANTHROPIC_API_KEY or GROQ_API_KEY)." 'Yellow'
  Say 'Then run this script again to build and prepare the database.' 'Yellow'
  Start-Process notepad $envFile
  exit 0
}
Say 'Preparing the database (safe to repeat)...'; npm --prefix "$root\backend" run migrate
Say 'Building the website...';                    npm --prefix "$root\frontend" run build
Say "`nAll set. Start it with:  powershell -ExecutionPolicy Bypass -File .\start-windows.ps1" 'Green'


