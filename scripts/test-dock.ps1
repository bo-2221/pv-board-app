# Prueft den pds-Andock-Helfer auf Windows: bauen, starten, ein Testfenster "pds Software" einpassen lassen
param([switch]$BuildOnly)
$ErrorActionPreference = 'Stop'
$exe = Join-Path $env:RUNNER_TEMP 'pvb-dock-test.exe'
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PWD 'src\pvb-dock.cs'))) -OutputAssembly $exe -OutputType ConsoleApplication -IgnoreWarnings
Write-Host "gebaut: $exe"
if ($BuildOnly) { exit 0 }
Add-Type 'using System; using System.Runtime.InteropServices; public static class TW { [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i); }'

# zwei Testfenster: "Fake App" (wie PV-Board) und "pds Software Client - Test"
$info = Join-Path $env:RUNNER_TEMP 'dock-info.txt'; $mv = Join-Path $env:RUNNER_TEMP 'dock-move.txt'
$forms = @"
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
`$a = New-Object Windows.Forms.Form; `$a.Text = 'Fake App'; `$a.StartPosition = 'Manual'; `$a.Bounds = New-Object Drawing.Rectangle 100,100,900,650
`$p = New-Object Windows.Forms.Form; `$p.Text = 'pds Software Client - Test'; `$p.StartPosition = 'Manual'; `$p.Bounds = New-Object Drawing.Rectangle 300,300,800,600
`$t = New-Object Windows.Forms.Timer; `$t.Interval = 150
`$t.add_Tick({ if (Test-Path '$mv') { Remove-Item '$mv'; `$a.Location = New-Object Drawing.Point 20,30 }
  `$c = `$a.PointToScreen([Drawing.Point]::Empty); `$r = `$p.Bounds; "`$(`$a.Handle) `$(`$c.X) `$(`$c.Y) `$(`$a.ClientSize.Width) `$(`$a.ClientSize.Height) `$(`$r.X) `$(`$r.Y) `$(`$r.Width) `$(`$r.Height) `$(`$p.Handle)" | Set-Content '$info' })
`$t.Start(); `$a.Show(); `$p.Show(); [Windows.Forms.Application]::Run(`$a)
"@
$ff = Join-Path $env:RUNNER_TEMP 'forms.ps1'; Set-Content $ff $forms
$fp = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $ff -PassThru
for ($i = 0; $i -lt 50 -and -not (Test-Path $info); $i++) { Start-Sleep -Milliseconds 200 }
function Info { for ($i = 0; $i -lt 5; $i++) { try { return (Get-Content $info -ErrorAction Stop).Split(' ') } catch { Start-Sleep -Milliseconds 100 } } }
function Docked($v) { [Math]::Abs([int]$v[5] - [int]$v[1]) -le 10 -and [Math]::Abs([int]$v[6] - ([int]$v[2] + 44)) -le 10 -and [Math]::Abs([int]$v[7] - [int]$v[3]) -le 20 }
$v = Info; Write-Host "vorher:      $($v -join ' ')"
$fail = @()

$psi = New-Object Diagnostics.ProcessStartInfo $exe
$psi.RedirectStandardInput = $true; $psi.RedirectStandardOutput = $true; $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
$h = [Diagnostics.Process]::Start($psi)
$h.StandardInput.WriteLine("app $($v[0]) 44"); $h.StandardInput.WriteLine('dock')
Start-Sleep -Seconds 2
$v = Info; Write-Host "angedockt:   $($v -join ' ')"; if (-not (Docked $v)) { $fail += 'andocken' }

Set-Content $mv '1'; Start-Sleep -Seconds 2
$v = Info; Write-Host "verschoben:  $($v -join ' ')"; if (-not (Docked $v)) { $fail += 'mitwandern' }

$pdsH = [IntPtr][long]$v[9]
$h.StandardInput.WriteLine('notitle 1'); Start-Sleep -Seconds 1
$st = [TW]::GetWindowLong($pdsH, -16); Write-Host ("ohne Titel:  Stil {0:X8}" -f $st); if ($st -band 0x00C00000) { $fail += 'titelleiste weg' }
$v = Info; Write-Host "             $($v -join ' ')"; if (-not (Docked $v)) { $fail += 'ohne Titel eingepasst' }

$h.StandardInput.WriteLine('exit'); $h.StandardInput.Close()
if (-not $h.WaitForExit(10000)) { $h.Kill(); $fail += 'beenden' }
$st = [TW]::GetWindowLong($pdsH, -16); Write-Host ("danach:      Stil {0:X8}" -f $st); if (($st -band 0x00C00000) -ne 0x00C00000) { $fail += 'titelleiste zurueck' }
$out = $h.StandardOutput.ReadToEnd(); $out -split "`n" | ForEach-Object { if ($_.Trim()) { Write-Host ('> ' + $_.Trim()) } }
Stop-Process -Id $fp.Id -Force -ErrorAction SilentlyContinue
if ($out -notmatch 'state main') { $fail += 'erkennen' }
if ($out -notmatch 'released') { $fail += 'freigeben' }
if ($fail.Count) { throw ('Fehlgeschlagen: ' + ($fail -join ', ')) }
Write-Host 'Andocken klappt'
