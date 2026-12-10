<#
.SYNOPSIS
    Optional Windows PowerShell helper to build and start SatGuard with Docker Compose.
.DESCRIPTION
    Verifies that the Docker daemon is reachable, runs `docker compose up --build -d`,
    and prints the local application URL once services start.
#>
$ErrorActionPreference = "Stop"

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Write-Error "Docker CLI not found. Install Docker Desktop and ensure 'docker' is on PATH."
}

docker info *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Error "Docker daemon is not running. Start Docker Desktop and try again."
}

Write-Host "Building and starting SatGuard containers..." -ForegroundColor Cyan
docker compose up --build -d
if ($LASTEXITCODE -ne 0) {
    Write-Error "docker compose up --build -d failed with exit code $LASTEXITCODE."
}

$frontendPort = if ($env:SATGUARD_FRONTEND_PORT) { $env:SATGUARD_FRONTEND_PORT } else { "3000" }
$apiPort = if ($env:SATGUARD_API_PORT) { $env:SATGUARD_API_PORT } else { "8000" }

Write-Host ""
Write-Host "SatGuard is starting:" -ForegroundColor Green
Write-Host "  Frontend UI : http://localhost:$frontendPort"
Write-Host "  Demo Mode   : http://localhost:$frontendPort/demo"
Write-Host "  API Health  : http://localhost:$apiPort/health"
Write-Host ""
Write-Host "Check status : docker compose ps"
Write-Host "Stop services: docker compose down"
