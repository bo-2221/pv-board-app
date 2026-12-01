# Startet den VM-Helfer wie pds-start.vbs und fragt /status ab
$ErrorActionPreference = 'Stop'
$hp = Join-Path $PWD 'vm\pvb-helfer.ps1'
$p = Start-Process powershell.exe -ArgumentList '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',"`"$hp`"" -PassThru -RedirectStandardError "$env:RUNNER_TEMP\h-err.txt" -RedirectStandardOutput "$env:RUNNER_TEMP\h-out.txt"
$ok = $false
for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep -Milliseconds 500
  try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 'http://127.0.0.1:8091/status'; Write-Host ("Antwort (" + $r.Content.Length + " Zeichen): " + $r.Content); $ok = $r.Content.Length -lt 3000; break } catch { }
  if ($p.HasExited) { Write-Host "Helfer beendet mit $($p.ExitCode)"; break }
}
Write-Host '--- stderr ---'; Get-Content "$env:RUNNER_TEMP\h-err.txt" -ErrorAction SilentlyContinue
Write-Host '--- stdout ---'; Get-Content "$env:RUNNER_TEMP\h-out.txt" -ErrorAction SilentlyContinue
Write-Host '--- log ---'; Get-Content "$env:TEMP\pvb-helfer.log" -ErrorAction SilentlyContinue
if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force }
if (-not $ok) { throw 'Helfer antwortet nicht' }
