# Prueft den pds-Andock-Helfer auf Windows: bauen, starten, ein Testfenster "pds Software" einpassen lassen
param([switch]$BuildOnly)
$ErrorActionPreference = 'Stop'
$exe = Join-Path $env:RUNNER_TEMP 'pvb-dock-test.exe'
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PWD 'src\pvb-dock.cs'))) -OutputAssembly $exe -OutputType ConsoleApplication -IgnoreWarnings
Write-Host "gebaut: $exe"
if ($BuildOnly) { exit 0 }

# zwei Testfenster: "Fake App" (wie PV-Board) und "pds Software Client - Test"
$info = Join-Path $env:RUNNER_TEMP 'dock-info.txt'
$forms = @"
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
`$a = New-Object Windows.Forms.Form; `$a.Text = 'Fake App'; `$a.StartPosition = 'Manual'; `$a.Bounds = New-Object Drawing.Rectangle 100,100,1200,800
`$p = New-Object Windows.Forms.Form; `$p.Text = 'pds Software Client - Test'; `$p.StartPosition = 'Manual'; `$p.Bounds = New-Object Drawing.Rectangle 300,300,900,700
`$t = New-Object Windows.Forms.Timer; `$t.Interval = 200
`$t.add_Tick({ `$c = `$a.PointToScreen([Drawing.Point]::Empty); `$r = `$p.Bounds; "`$(`$a.Handle) `$(`$c.X) `$(`$c.Y) `$(`$a.ClientSize.Width) `$(`$a.ClientSize.Height) `$(`$r.X) `$(`$r.Y) `$(`$r.Width) `$(`$r.Height) `$(`$p.FormBorderStyle)" | Set-Content '$info' })
`$t.Start(); `$a.Show(); `$p.Show(); [Windows.Forms.Application]::Run(`$a)
"@
$ff = Join-Path $env:RUNNER_TEMP 'forms.ps1'; Set-Content $ff $forms
$fp = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $ff -PassThru
for ($i = 0; $i -lt 50 -and -not (Test-Path $info); $i++) { Start-Sleep -Milliseconds 200 }
$v = (Get-Content $info).Split(' ')
Write-Host "vorher: $($v -join ' ')"

$psi = New-Object Diagnostics.ProcessStartInfo $exe
$psi.RedirectStandardInput = $true; $psi.RedirectStandardOutput = $true; $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
$h = [Diagnostics.Process]::Start($psi)
$h.StandardInput.WriteLine("app $($v[0]) 44"); $h.StandardInput.WriteLine('dock'); Start-Sleep -Milliseconds 300; $h.StandardInput.WriteLine('debug')
Start-Sleep -Seconds 2
$v = (Get-Content $info).Split(' ')
Write-Host "angedockt: $($v -join ' ')"
$ok = [Math]::Abs([int]$v[5] - [int]$v[1]) -le 10 -and [Math]::Abs([int]$v[6] - ([int]$v[2] + 44)) -le 10 -and [Math]::Abs([int]$v[7] - [int]$v[3]) -le 20
$h.StandardInput.WriteLine('exit'); $h.StandardInput.Close()
if (-not $h.WaitForExit(10000)) { $h.Kill(); throw 'Helfer endet nicht' }
$out = $h.StandardOutput.ReadToEnd(); Write-Host '--- Ausgabe ---'; $out -split "`n" | ForEach-Object { Write-Host ('> ' + $_) }
Stop-Process -Id $fp.Id -Force -ErrorAction SilentlyContinue
if ($out -notmatch 'state main') { throw 'Testfenster wurde nicht als pds erkannt' }
if ($out -notmatch 'released') { throw 'Helfer hat nicht sauber beendet' }
if (-not $ok) { throw 'pds-Testfenster liegt nicht im Inhaltsbereich' }
Write-Host 'Andocken klappt'
