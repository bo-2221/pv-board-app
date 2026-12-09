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

# --- Automatische Anmeldung: nachgebautes Anmeldefenster (Prozessname enthaelt "pds"), Passwort mit Sonderzeichen ---
$U = 'markus.test'; $P = 'P' + [char]0xE4 + '$s@1+{x}%~^(y)'
$res = Join-Path $env:RUNNER_TEMP 'login-res.txt'
$lf = @"
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
`$f = New-Object Windows.Forms.Form; `$f.Text = 'pds Anmeldung'; `$f.FormBorderStyle = 'FixedDialog'; `$f.MaximizeBox = `$false; `$f.StartPosition = 'Manual'; `$f.Bounds = New-Object Drawing.Rectangle 200,100,480,600
`$u = New-Object Windows.Forms.TextBox; `$u.Location = New-Object Drawing.Point 40,300; `$u.Width = 380
`$p = New-Object Windows.Forms.TextBox; `$p.Location = New-Object Drawing.Point 40,360; `$p.Width = 380; `$p.UseSystemPasswordChar = `$true
`$b = New-Object Windows.Forms.Button; `$b.Text = 'Anmelden'; `$b.Location = New-Object Drawing.Point 320,420
`$b.Add_Click({ [IO.File]::WriteAllText('$res', `$u.Text + '|' + `$p.Text, [Text.Encoding]::UTF8); `$f.Close() })
`$f.Controls.AddRange(@(`$u, `$p, `$b)); `$f.AcceptButton = `$b
`$f.Add_Shown({ `$f.Activate(); `$u.Focus() })
[Windows.Forms.Application]::Run(`$f)
"@
$lfFile = Join-Path $env:RUNNER_TEMP 'loginform.ps1'; [IO.File]::WriteAllText($lfFile, $lf, [Text.Encoding]::UTF8)
$pdsPs = Join-Path $env:RUNNER_TEMP 'pds-test.exe'; Copy-Item "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe" $pdsPs -Force
function LoginForm { Remove-Item $res -ErrorAction SilentlyContinue; $x = Start-Process $pdsPs -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $lfFile -PassThru; Start-Sleep -Seconds 3; $x }
function Check($name) { for ($i = 0; $i -lt 30 -and -not (Test-Path $res); $i++) { Start-Sleep -Milliseconds 200 }
  $got = if (Test-Path $res) { [IO.File]::ReadAllText($res, [Text.Encoding]::UTF8) } else { '(nichts)' }
  Write-Host "$name eingetragen: $($got.Split('|')[0]) / Passwort $(if ($got -eq "$U|$P") { 'stimmt' } else { 'FALSCH' })"
  if ($got -ne "$U|$P") { Write-Host ('  erwartet: ' + "$U|$P"); Write-Host ('  bekommen: ' + $got) }
  $got -eq "$U|$P" }

# 1) Windows-Helfer pvb-dock
$lp = LoginForm
$h = [Diagnostics.Process]::Start($psi)
$b64 = { param($s) [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($s)) }
Start-Sleep -Seconds 1
$h.StandardInput.WriteLine('login ' + (& $b64 $U) + ' ' + (& $b64 $P))
$ok1 = Check 'pvb-dock'
$h.StandardInput.WriteLine('exit'); $h.StandardInput.Close(); [void]$h.WaitForExit(5000)
$o = $h.StandardOutput.ReadToEnd(); $o -split "`n" | ForEach-Object { if ($_.Trim()) { Write-Host ('> ' + $_.Trim()) } }
Stop-Process -Id $lp.Id -Force -ErrorAction SilentlyContinue
if (-not $ok1) { throw 'pvb-dock: Anmeldung falsch eingetragen' }

# 2) Helfer in der VM (pvb-helfer.ps1): Syntax pruefen, C#-Teil bauen, gleiche Anmeldung eintippen
$hp = Join-Path $PWD 'vm\pvb-helfer.ps1'
$err = $null; [void][Management.Automation.Language.Parser]::ParseFile($hp, [ref]$null, [ref]$err)
if ($err.Count) { throw ('pvb-helfer.ps1: ' + ($err | ForEach-Object { $_.Message + ' (Zeile ' + $_.Extent.StartLineNumber + ')' }) -join '; ') }
$src = [IO.File]::ReadAllText($hp); $i0 = $src.IndexOf("Add-Type @'") + 11; $cs = $src.Substring($i0, $src.IndexOf("'@", $i0) - $i0)
Add-Type -TypeDefinition $cs
$lp = LoginForm
$win = $null
foreach ($w in [PvbWin]::Visible()) { if ([PvbWin]::Title($w) -eq 'pds Anmeldung') { $win = $w } }
if (-not $win) { throw 'Anmeldefenster nicht gefunden' }
$r = [PvbWin]::TypeLogin($win, $U, $P); Write-Host "pvb-helfer TypeLogin: '$r'"
$ok2 = Check 'pvb-helfer'
Stop-Process -Id $lp.Id -Force -ErrorAction SilentlyContinue
if (-not $ok2) { throw 'pvb-helfer: Anmeldung falsch eingetragen' }
Write-Host 'Anmeldung klappt'

# --- Rueckfrage mit vorausgewaehltem "Nein": Helfer muss "Ja" waehlen ---
$yres = Join-Path $env:RUNNER_TEMP 'yes-res.txt'; Remove-Item $yres -ErrorAction SilentlyContinue
$yf = @"
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
`$f = New-Object Windows.Forms.Form; `$f.Text = 'Achtung'; `$f.FormBorderStyle = 'FixedDialog'; `$f.StartPosition = 'Manual'; `$f.Bounds = New-Object Drawing.Rectangle 300,200,760,320
`$j = New-Object Windows.Forms.Button; `$j.Text = '&Ja'; `$j.Location = New-Object Drawing.Point 560,240
`$n = New-Object Windows.Forms.Button; `$n.Text = '&Nein'; `$n.Location = New-Object Drawing.Point 650,240
`$j.Add_Click({ [IO.File]::WriteAllText('$yres', 'ja'); `$f.Close() }); `$n.Add_Click({ [IO.File]::WriteAllText('$yres', 'nein'); `$f.Close() })
`$f.Controls.AddRange(@(`$j, `$n)); `$f.AcceptButton = `$n
`$f.Add_Shown({ `$f.Activate(); `$n.Focus() })
[Windows.Forms.Application]::Run(`$f)
"@
$yfFile = Join-Path $env:RUNNER_TEMP 'yesform.ps1'; Set-Content $yfFile $yf
$yp = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $yfFile -PassThru; Start-Sleep -Seconds 3
$ywin = $null; foreach ($w in [PvbWin]::Visible()) { if ([PvbWin]::Title($w) -eq 'Achtung') { $ywin = $w } }
if (-not $ywin) { throw 'Rueckfrage-Fenster nicht gefunden' }
$ok = [PvbWin]::PressYes($ywin); Start-Sleep -Seconds 1
$got = if (Test-Path $yres) { Get-Content $yres } else { '(nichts)' }
Write-Host "Rueckfrage: PressYes=$ok, gewaehlt: $got"
Stop-Process -Id $yp.Id -Force -ErrorAction SilentlyContinue
if ($got -ne 'ja') { throw 'Rueckfrage nicht mit Ja beantwortet' }
Write-Host 'Ja-Antwort klappt'

# --- Beenden: pds-Fenster schliessen, Rueckfrage ("Nein" vorausgewaehlt) mit Ja beantworten ---
$cres = Join-Path $env:RUNNER_TEMP 'close-res.txt'; Remove-Item $cres -ErrorAction SilentlyContinue
$cf = @"
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
`$p = New-Object Windows.Forms.Form; `$p.Text = 'pds Software Client - Beenden'; `$p.StartPosition = 'Manual'; `$p.Bounds = New-Object Drawing.Rectangle 200,150,900,650
`$p.Add_FormClosing({ param(`$s, `$e)
  `$f = New-Object Windows.Forms.Form; `$f.Text = 'Beenden'; `$f.FormBorderStyle = 'FixedDialog'; `$f.StartPosition = 'Manual'; `$f.Bounds = New-Object Drawing.Rectangle 400,300,420,180
  `$j = New-Object Windows.Forms.Button; `$j.Text = '&Ja'; `$j.Location = New-Object Drawing.Point 220,100; `$j.DialogResult = 'Yes'
  `$n = New-Object Windows.Forms.Button; `$n.Text = '&Nein'; `$n.Location = New-Object Drawing.Point 310,100; `$n.DialogResult = 'No'
  `$f.Controls.AddRange(@(`$j, `$n)); `$f.AcceptButton = `$n; `$f.Add_Shown({ `$f.Activate(); `$n.Focus() })
  `$r = `$f.ShowDialog(`$p); [IO.File]::WriteAllText('$cres', [string]`$r); if (`$r -ne 'Yes') { `$e.Cancel = `$true } })
[Windows.Forms.Application]::Run(`$p)
"@
$cfFile = Join-Path $env:RUNNER_TEMP 'closeform.ps1'; Set-Content $cfFile $cf
$cp = Start-Process powershell -WindowStyle Hidden -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $cfFile -PassThru; Start-Sleep -Seconds 3
$h = [Diagnostics.Process]::Start($psi)
$h.StandardInput.WriteLine('close'); $h.StandardInput.WriteLine('exit'); $h.StandardInput.Close()
if (-not $h.WaitForExit(30000)) { $h.Kill() }
$out = $h.StandardOutput.ReadToEnd(); $out -split "`n" | ForEach-Object { if ($_.Trim()) { Write-Host ('> ' + $_.Trim()) } }
$got = if (Test-Path $cres) { Get-Content $cres } else { '(keine Rueckfrage)' }
Write-Host "Beenden: Rueckfrage $got"
Stop-Process -Id $cp.Id -Force -ErrorAction SilentlyContinue
if ($got -ne 'Yes' -or $out -notmatch 'closed ok') { throw 'pds beim Beenden nicht sauber geschlossen' }
Write-Host 'Beenden klappt'
