# start-local.ps1 — bring the Detailer Appraisal Tracker up locally (DB + API + Web).
# Right-click → "Run with PowerShell", or run:  powershell -ExecutionPolicy Bypass -File .\start-local.ps1
# Safe to run after every reboot — the database keeps its data.

$root = $PSScriptRoot
Write-Host "Detailer Appraisal Tracker — local startup" -ForegroundColor Cyan

# 1) Ensure Docker engine is running
docker ps *> $null
if (-not $?) {
  Write-Host "Starting Docker Desktop..."
  $dd = "$env:ProgramFiles\Docker\Docker\Docker Desktop.exe"
  if (Test-Path $dd) { Start-Process $dd }
  Write-Host "Waiting for Docker engine (can take 1-2 min)..."
  for ($i = 0; $i -lt 60; $i++) { Start-Sleep 5; docker ps *> $null; if ($?) { break } }
  docker ps *> $null
  if (-not $?) { Write-Host "Docker did not start. Open Docker Desktop manually, then re-run." -ForegroundColor Red; exit 1 }
}
Write-Host "Docker is ready." -ForegroundColor Green

# 2) Ensure the Postgres container (5544 -> 5432 to avoid clashing with other projects on 5432)
$created = $false
$exists = (docker ps -a --filter name=detailer-db --format "{{.Names}}")
if ($exists -eq "detailer-db") {
  docker start detailer-db | Out-Null
} else {
  Write-Host "Creating Postgres container..."
  docker run -d --name detailer-db -e POSTGRES_USER=detailer -e POSTGRES_PASSWORD=detailer -e POSTGRES_DB=detailer -p 5544:5432 postgres:16-alpine | Out-Null
  $created = $true
}
Write-Host "Waiting for Postgres..."
for ($i = 0; $i -lt 30; $i++) { docker exec detailer-db pg_isready -U detailer *> $null; if ($?) { break }; Start-Sleep 1 }

# 3) Migrate (and seed only on a brand-new database)
Push-Location "$root\apps\api"
if (-not (Test-Path "dist\main.js")) { Write-Host "Building API..."; npm run build }
npx prisma migrate deploy | Out-Null
if ($created) { Write-Host "Seeding new database..."; npx prisma db seed | Out-Null }
Pop-Location

# 4) Launch API and Web in their own windows
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd `"$root\apps\api`"; node dist/main.js"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd `"$root\apps\web`"; `$env:VITE_API_TARGET='http://localhost:3009'; npm run dev -- --port 5173 --strictPort"

Write-Host ""
Write-Host "Started. Two windows opened (API + Web). Give them ~5 seconds, then open:" -ForegroundColor Green
Write-Host "  http://localhost:5173" -ForegroundColor Yellow
Write-Host "  Login (user ID + password): admin / admin12345  — change it after first sign-in."
Write-Host "  Add everyone else from the in-app Users screen (each gets their own ID + password)."
Write-Host ""
Write-Host "To stop: close those two windows. The database keeps running (docker stop detailer-db to stop it)."
