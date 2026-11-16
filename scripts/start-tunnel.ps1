# Shares this computer's Entrello on the internet through a Cloudflare quick tunnel, for testing from another
# laptop or with a friend. It:
#   - starts cloudflared, which gives a random https://<words>.trycloudflare.com address
#   - sets APP_URL in .env.local to that address (sign-in and saving only accept the address in APP_URL), and
#     AUTH_TRUSTED_IP_HEADER=cf-connecting-ip so sign-in limits count each visitor, not the tunnel, separately
#   - restarts the website and workers with scripts/start-local.ps1 so they use the new address
#   - waits until the address answers from the internet, then prints it
# The address changes every time the tunnel starts, so run this again after a restart and send the new link.
#
#   pwsh -File scripts/start-tunnel.ps1          start (or restart) the tunnel and the website
#   pwsh -File scripts/start-tunnel.ps1 -Build   rebuild the app first, for code changes
#   pwsh -File scripts/start-tunnel.ps1 -Stop    stop the tunnel and go back to http://127.0.0.1:3000
#
# Anyone with the link can open the site and sign up. Share it only with people you trust, and stop the tunnel when
# you are done. This computer must stay on and awake while others use it.
param([switch]$Build,[switch]$Stop)
$ErrorActionPreference='Stop'
$repo=Split-Path -Parent $PSScriptRoot
Set-Location $repo
# PATH folders saved in Windows, once each (see start-local.ps1: a PATH over ~8,191 characters hides npm from cmd.exe).
$seen=[System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
$env:Path=((@([Environment]::GetEnvironmentVariable('Path','Machine'),[Environment]::GetEnvironmentVariable('Path','User'),$env:Path) -join ';') -split ';'|Where-Object{$_ -and $seen.Add($_.TrimEnd('\'))}) -join ';'
$pwsh=Join-Path $PSHOME 'pwsh.exe'
$startLocal=Join-Path $PSScriptRoot 'start-local.ps1'
$envFile=Join-Path $repo '.env.local'
$localUrl='http://127.0.0.1:3000'
$log=Join-Path $repo 'logs\tunnel.log'

# Sets (or, with $null, removes) KEY=value lines in .env.local and keeps every other line as it was.
function Set-EnvValues([hashtable]$values){
  $lines=[System.Collections.Generic.List[string]]::new()
  foreach($line in (Get-Content -LiteralPath $envFile)){if(-not ($values.Keys|Where-Object{$line -like "$_=*"})){$lines.Add($line)}}
  foreach($key in $values.Keys){if($null -ne $values[$key]){$lines.Add("$key=$($values[$key])")}}
  Set-Content -LiteralPath $envFile -Value $lines -Encoding utf8NoBOM
}
function Find-Tunnel{Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'"|Where-Object{$_.CommandLine -match [regex]::Escape("--url $localUrl")}}
function Restart-Entrello([switch]$WithBuild){
  & $pwsh -NoProfile -File $startLocal -Stop|Out-Host
  $start=@('-NoProfile','-File',$startLocal); if($WithBuild){$start+='-Build'}
  & $pwsh @start|Out-Host
  if($LASTEXITCODE){throw 'Entrello did not start. See the output above.'}
}

if(-not (Test-Path -LiteralPath $envFile)){throw 'Missing .env.local. Copy .env.example to .env.local and run npm run db:setup first.'}

if($Stop){
  Find-Tunnel|ForEach-Object{Stop-Process -Id $_.ProcessId -Force}
  Set-EnvValues @{APP_URL=$localUrl;AUTH_TRUSTED_IP_HEADER=$null}
  'Tunnel stopped. APP_URL is back to http://127.0.0.1:3000; restarting Entrello so it uses it...'
  Restart-Entrello
  "Entrello is only on this computer again: $localUrl"
  return
}

$cloudflared=(Get-Command cloudflared -ErrorAction SilentlyContinue)?.Source
if(-not $cloudflared){$cloudflared=@("${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe","$env:ProgramFiles\cloudflared\cloudflared.exe")|Where-Object{Test-Path $_}|Select-Object -First 1}
if(-not $cloudflared){throw 'cloudflared is not installed. Install it with: winget install --id Cloudflare.cloudflared --exact'}

# One tunnel at a time: a new one replaces the old one (and its address).
Find-Tunnel|ForEach-Object{'Stopping the previous tunnel...'; Stop-Process -Id $_.ProcessId -Force}
New-Item -ItemType Directory -Force (Split-Path $log)|Out-Null
Remove-Item -LiteralPath $log -ErrorAction SilentlyContinue
'Starting the Cloudflare tunnel...'
# cloudflared writes its messages, including the new address, to standard error. It runs hidden and keeps running
# after this window closes; -Stop ends it.
Start-Process -FilePath $cloudflared -ArgumentList @('tunnel','--no-autoupdate','--url',$localUrl) -WindowStyle Hidden -RedirectStandardError $log -RedirectStandardOutput "$log.out"|Out-Null
$url=$null
foreach($i in 1..60){
  if(Test-Path -LiteralPath $log){$found=Select-String -LiteralPath $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -AllMatches|Select-Object -First 1; if($found){$url=$found.Matches[0].Value; break}}
  Start-Sleep -Seconds 1
}
if(-not $url){Find-Tunnel|ForEach-Object{Stop-Process -Id $_.ProcessId -Force}; throw "Cloudflare did not give an address within a minute. See $log."}

Set-EnvValues @{APP_URL=$url;AUTH_TRUSTED_IP_HEADER='cf-connecting-ip'}
"Tunnel address: $url (saved as APP_URL in .env.local). Restarting Entrello so it uses it..."
Restart-Entrello -WithBuild:$Build
# start-local.ps1 waits 30 seconds; give a slow first start a little longer before giving up.
$up=$false
foreach($i in 1..30){try{if((Invoke-WebRequest "$localUrl/api/health" -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200){$up=$true;break}}catch{}; Start-Sleep -Seconds 2}
if(-not $up){throw "The website did not start on $localUrl, so the tunnel has nothing to show. See logs\server.log, then run this script again."}

# A new address can take a little while to reach Cloudflare's network.
'Waiting for the address to answer from the internet...'
foreach($i in 1..60){
  try{if((Invoke-WebRequest "$url/api/health" -UseBasicParsing -TimeoutSec 5).StatusCode -eq 200){
    ''
    "Entrello is online at: $url"
    '  - Send this link to anyone who should test it, and use it on this computer too: while the tunnel runs,'
    '    sign-in and saving only work through this address, not http://127.0.0.1:3000.'
    '  - Sign-up emails still go to the inbox on this computer: http://127.0.0.1:8025'
    '  - Stop sharing with: pwsh -File scripts/start-tunnel.ps1 -Stop'
    return
  }}catch{}
  Start-Sleep -Seconds 2
}
"The tunnel started but $url has not answered yet. Try it in a minute; if it still fails, see $log and logs\server.log."
