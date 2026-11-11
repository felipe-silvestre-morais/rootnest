# Starts everything Rootnest needs locally, in one Windows Terminal window:
#   - the Docker services (PostgreSQL, SeaweedFS storage, Mailpit email)
#   - the web server (npm start, the production build) on http://127.0.0.1:3000
#   - the AI worker and the email worker
# Each process restarts by itself if it stops, and writes its output to logs\<name>.log.
# Windows Terminal runs on its own, so closing or restarting an editor or Claude does not stop them.
#
#   pwsh -File scripts/start-local.ps1           start (builds first if there is no build yet)
#   pwsh -File scripts/start-local.ps1 -Build    rebuild the app first, for code changes
#   pwsh -File scripts/start-local.ps1 -Stop     stop the server and workers (Docker keeps running)
param([switch]$Build,[switch]$Stop,[ValidateSet('','server','ai','email')][string]$Run='')
$ErrorActionPreference='Stop'
$repo=Split-Path -Parent $PSScriptRoot
Set-Location $repo
$commands=@{server='npm start';ai='npm run ai:worker -- --watch';email='npm run auth:worker'}
$titles=@{server='rootnest server';ai='rootnest ai worker';email='rootnest email worker'}

function Find-Rootnest{Get-CimInstance Win32_Process -Filter "Name='node.exe'"|Where-Object{$_.CommandLine -match 'standalone[\\/]server\.js|scripts/ai-worker\.ts|scripts/deliver-email\.ts'}}

# One tab: run the command, keep a log, and start it again if it stops.
if($Run){
  New-Item -ItemType Directory -Force (Join-Path $repo 'logs')|Out-Null
  $log=Join-Path $repo "logs\$Run.log"
  $Host.UI.RawUI.WindowTitle=$titles[$Run]
  while($true){
    "`n=== $(Get-Date -Format s) starting: $($commands[$Run])"|Tee-Object -FilePath $log -Append
    cmd /c "$($commands[$Run]) 2>&1"|Tee-Object -FilePath $log -Append
    "=== $(Get-Date -Format s) stopped with exit code $LASTEXITCODE. Restarting in 5 seconds; close this tab to stop it."|Tee-Object -FilePath $log -Append
    Start-Sleep -Seconds 5
  }
}

if($Stop){
  # The tabs' restart loops end when their windows close; stop the Node processes too.
  Get-CimInstance Win32_Process -Filter "Name='pwsh.exe'"|Where-Object{$_.CommandLine -match 'start-local\.ps1.*-Run'}|ForEach-Object{Stop-Process -Id $_.ProcessId -Force}
  Find-Rootnest|ForEach-Object{Stop-Process -Id $_.ProcessId -Force}
  'Rootnest server and workers stopped. Docker services are still running (npm run db:down stops them).'
  return
}

if(Find-Rootnest){throw 'Rootnest is already running. Stop it first: pwsh -File scripts/start-local.ps1 -Stop'}
if(-not (Test-Path '.env.local')){throw 'Missing .env.local. Copy .env.example to .env.local and run npm run db:setup first.'}

'Starting Docker services (PostgreSQL, storage, email)...'
docker compose up -d --wait
if($LASTEXITCODE){throw 'Docker services did not start. Is Docker Desktop running?'}

if($Build -or -not (Test-Path '.next/standalone/server.js')){
  'Building the app...'
  npm run build
  if($LASTEXITCODE){throw 'The build failed. See the output above.'}
}

# One window, three tabs. Each tab runs this script with -Run.
# Start-Process does not quote list items, so build one quoted command line.
$script=Join-Path $PSScriptRoot 'start-local.ps1'
# The full path of this PowerShell: the Microsoft Store version's "pwsh" shortcut is not always found by Windows Terminal.
$pwsh=Join-Path $PSHOME 'pwsh.exe'
$tabs=foreach($name in 'server','ai','email'){"new-tab --title `"$($titles[$name])`" -d `"$repo`" `"$pwsh`" -NoExit -File `"$script`" -Run $name"}
Start-Process wt.exe -ArgumentList ('-w new '+($tabs -join ' ; '))

'Waiting for http://127.0.0.1:3000 ...'
foreach($i in 1..30){
  try{if((Invoke-WebRequest 'http://127.0.0.1:3000/api/health' -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200){'Rootnest is up at http://127.0.0.1:3000 (email inbox: http://127.0.0.1:8025). Logs are in logs\.';return}}catch{}
  Start-Sleep -Seconds 1
}
'The server has not answered yet. Check the "rootnest server" tab or logs\server.log.'
