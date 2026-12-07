# PV-Board-Helfer fuer die pds-VM  (C:\PDS-Start\pvb-helfer.ps1)
# Wird von pds-start.vbs unsichtbar in der pds-Sitzung gestartet und nimmt nur diese festen
# Befehle der PV-Board-App an (Port 8091, Firewall nur fuers Heimnetz):
#   /status                  ist pds offen und auf voller Groesse?
#   /max                     pds-Hauptfenster maximieren
#   /explorer?f=...          Dateifenster (pvb-dateien.ps1) rechts neben pds oeffnen: ablage, mac, dokumente, downloads, desktop
#   /explorer-close          Dateifenster schliessen
#   /select?name=..&size=..  warten, bis die Datei vom Mac in B:\ liegt, dann Dateifenster mit der Datei markiert oeffnen
#   /pending                 Stand der Dateien, die gerade vom Mac kommen
#   /login-setup             kleines Fenster zum Hinterlegen der pds-Anmeldung oeffnen (Passwort bleibt in der VM)
#   /pds-close               pds sauber beenden (Rueckfrage bestaetigen) - vor dem Herunterfahren der VM
# Ausserdem bringt er das pds-Hauptfenster einmal auf volle Groesse (das Anmeldefenster nicht)
# und meldet pds automatisch an, wenn eine Anmeldung hinterlegt ist. Wird diese Datei ersetzt, startet er sich selbst neu.
# Das Passwort liegt verschluesselt (Windows, nur dieses Benutzerkonto) in %LOCALAPPDATA%\PV-Board\pds-anmeldung.xml.
param([switch]$Einrichten)

$ErrorActionPreference = 'SilentlyContinue'
$Version = '1.8'
$LoginFile = Join-Path $env:LOCALAPPDATA 'PV-Board\pds-anmeldung.xml'
$LogFile = Join-Path $env:TEMP 'pvb-helfer.log'
function HLog($t) {
  try {
    if ((Test-Path -LiteralPath $LogFile) -and (Get-Item -LiteralPath $LogFile).Length -gt 200000) { Remove-Item -LiteralPath $LogFile -Force }
    Add-Content -LiteralPath $LogFile -Value ((Get-Date).ToString('dd.MM. HH:mm:ss') + '  ' + $t) -Encoding UTF8
  } catch {}
}
function LogTail { if (Test-Path -LiteralPath $LogFile) { @(Get-Content -LiteralPath $LogFile -Tail 14 | ForEach-Object { [string]$_ }) } else { @() } }   # nur Text - sonst haengt PowerShell Dateidetails an und die Antwort wird riesig

# --- Anmeldung hinterlegen (eigenes kleines Fenster, wird ueber /login-setup gestartet) ---
if ($Einrichten) {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  [Windows.Forms.Application]::EnableVisualStyles()
  $old = $null; if (Test-Path -LiteralPath $LoginFile) { $old = Import-Clixml -LiteralPath $LoginFile }
  $f = New-Object Windows.Forms.Form
  $f.Text = 'pds-Anmeldung f' + [char]0xFC + 'r PV-Board'; $f.FormBorderStyle = 'FixedDialog'; $f.MaximizeBox = $false; $f.MinimizeBox = $false
  $f.StartPosition = 'CenterScreen'; $f.TopMost = $true; $f.ClientSize = New-Object Drawing.Size 420, 300; $f.BackColor = [Drawing.Color]::White
  $f.Font = New-Object Drawing.Font('Segoe UI', 10)
  $head = New-Object Windows.Forms.Panel; $head.Dock = 'Top'; $head.Height = 54; $head.BackColor = [Drawing.Color]::FromArgb(26, 44, 75)
  $ht = New-Object Windows.Forms.Label; $ht.Text = 'pds automatisch anmelden'; $ht.ForeColor = [Drawing.Color]::White; $ht.Font = New-Object Drawing.Font('Segoe UI Semibold', 12); $ht.AutoSize = $true; $ht.Location = New-Object Drawing.Point 18, 15
  $head.Controls.Add($ht); $f.Controls.Add($head)
  $mk = { param($t, $y) $l = New-Object Windows.Forms.Label; $l.Text = $t; $l.AutoSize = $true; $l.ForeColor = [Drawing.Color]::FromArgb(60, 74, 94); $l.Location = New-Object Drawing.Point 20, $y; $f.Controls.Add($l) }
  & $mk 'Benutzername' 70
  $tu = New-Object Windows.Forms.TextBox; $tu.Location = New-Object Drawing.Point 20, 92; $tu.Width = 380; $f.Controls.Add($tu)
  & $mk 'Passwort' 128
  $tp = New-Object Windows.Forms.TextBox; $tp.Location = New-Object Drawing.Point 20, 150; $tp.Width = 380; $tp.UseSystemPasswordChar = $true; $f.Controls.Add($tp)
  $cb = New-Object Windows.Forms.CheckBox; $cb.Text = 'Beim Start von pds automatisch anmelden'; $cb.AutoSize = $true; $cb.Location = New-Object Drawing.Point 20, 190; $cb.Checked = $true; $f.Controls.Add($cb)
  $note = New-Object Windows.Forms.Label; $note.AutoSize = $false; $note.Size = New-Object Drawing.Size 380, 20; $note.Location = New-Object Drawing.Point 20, 218; $note.ForeColor = [Drawing.Color]::FromArgb(120, 130, 145); $note.Font = New-Object Drawing.Font('Segoe UI', 8.5)
  $note.Text = 'Das Passwort bleibt verschl' + [char]0xFC + 'sselt in dieser VM.'; $f.Controls.Add($note)
  if ($old) { $tu.Text = [string]$old.User; $cb.Checked = [bool]$old.Auto; $tp.Text = ''; $note.Text = 'Hinterlegt. Passwort leer lassen = unver' + [char]0xE4 + 'ndert.' }
  $bs = New-Object Windows.Forms.Button; $bs.Text = 'Speichern'; $bs.Size = New-Object Drawing.Size 110, 32; $bs.Location = New-Object Drawing.Point 290, 252
  $bs.BackColor = [Drawing.Color]::FromArgb(47, 111, 214); $bs.ForeColor = [Drawing.Color]::White; $bs.FlatStyle = 'Flat'; $bs.FlatAppearance.BorderSize = 0; $bs.Cursor = [Windows.Forms.Cursors]::Hand
  $bc = New-Object Windows.Forms.Button; $bc.Text = 'Abbrechen'; $bc.Size = New-Object Drawing.Size 100, 32; $bc.Location = New-Object Drawing.Point 182, 252; $bc.FlatStyle = 'Flat'; $bc.Cursor = [Windows.Forms.Cursors]::Hand
  $bd = New-Object Windows.Forms.Button; $bd.Text = 'Entfernen'; $bd.Size = New-Object Drawing.Size 100, 32; $bd.Location = New-Object Drawing.Point 20, 252; $bd.FlatStyle = 'Flat'; $bd.Cursor = [Windows.Forms.Cursors]::Hand; $bd.Visible = [bool]$old
  $bs.Add_Click({
    $u = $tu.Text.Trim()
    if (-not $u) { $note.ForeColor = [Drawing.Color]::FromArgb(200, 40, 40); $note.Text = 'Bitte den Benutzernamen eintragen.'; return }
    if ($tp.Text) { $pw = ConvertTo-SecureString $tp.Text -AsPlainText -Force } elseif ($old) { $pw = $old.Pass } else { $note.ForeColor = [Drawing.Color]::FromArgb(200, 40, 40); $note.Text = 'Bitte das Passwort eintragen.'; return }
    New-Item -ItemType Directory -Force -Path (Split-Path $LoginFile) | Out-Null
    @{ User = $u; Pass = $pw; Auto = $cb.Checked } | Export-Clixml -LiteralPath $LoginFile
    $f.Close()
  })
  $bc.Add_Click({ $f.Close() })
  $bd.Add_Click({ Remove-Item -LiteralPath $LoginFile -Force; $f.Close() })
  $f.Controls.AddRange(@($bs, $bc, $bd)); $f.AcceptButton = $bs; $f.CancelButton = $bc
  $f.Add_Shown({ $f.Activate(); if ($tu.Text) { $tp.Focus() } else { $tu.Focus() } })
  [void]$f.ShowDialog()
  exit
}
$Port = 8091

Add-Type @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class PvbWin {
  delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr p);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint c);
  [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern void keybd_event(byte v, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  static bool FrontWin(IntPtr h) {
    if (IsIconic(h)) ShowWindow(h, 9);
    uint d; IntPtr fg = GetForegroundWindow();
    uint fgT = GetWindowThreadProcessId(fg, out d), tgT = GetWindowThreadProcessId(h, out d), me = GetCurrentThreadId();
    AttachThreadInput(me, fgT, true); AttachThreadInput(me, tgT, true);
    if (fg != h) { keybd_event(0x87, 0, 0, UIntPtr.Zero); keybd_event(0x87, 0, 2, UIntPtr.Zero); }   // F24: hebt die Vordergrund-Sperre auf, ohne wie Alt ein Fenstermenue zu oeffnen
    BringWindowToTop(h); SetForegroundWindow(h);
    AttachThreadInput(me, fgT, false); AttachThreadInput(me, tgT, false);
    return GetForegroundWindow() == h;
  }
  // --- Tippen ins pds-Anmeldefenster (wie eine echte Tastatur) ---
  [StructLayout(LayoutKind.Sequential)] struct KBI { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct MSI { public int dx, dy; public uint data, flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct INU { [FieldOffset(0)] public MSI mi; [FieldOffset(0)] public KBI ki; }
  [StructLayout(LayoutKind.Sequential)] struct INP { public uint type; public INU u; }
  [DllImport("user32.dll")] static extern uint SendInput(uint n, INP[] i, int size);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern short VkKeyScanW(char c);
  static void KeyEv(ushort vk, ushort scan, uint fl) {
    INP[] a = new INP[1]; a[0].type = 1; a[0].u.ki.vk = vk; a[0].u.ki.scan = scan; a[0].u.ki.flags = fl;
    SendInput(1, a, Marshal.SizeOf(typeof(INP))); System.Threading.Thread.Sleep(12);
  }
  static void Down(ushort vk) { KeyEv(vk, 0, 0); }
  static void Up(ushort vk) { KeyEv(vk, 0, 2); }
  static void Tap(ushort vk) { Down(vk); Up(vk); }
  static void Combo(ushort mod, ushort vk) { Down(mod); Tap(vk); Up(mod); }
  static void TypeText(string s) {
    foreach (char c in s) {
      short r = VkKeyScanW(c);
      if (r == -1) { KeyEv(0, c, 4); KeyEv(0, c, 4 | 2); continue; }      // Zeichen ohne Taste: als Unicode
      ushort vk = (ushort)(r & 0xff); int sh = (r >> 8) & 0xff;
      if ((sh & 2) != 0) Down(0x11); if ((sh & 4) != 0) Down(0x12); if ((sh & 1) != 0) Down(0x10);
      Tap(vk);
      if ((sh & 1) != 0) Up(0x10); if ((sh & 4) != 0) Up(0x12); if ((sh & 2) != 0) Up(0x11);
    }
  }
  // Benutzername und Passwort eintragen und "Anmelden" druecken. Bricht ab, sobald ein anderes Fenster vorne ist.
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  public static void CloseWin(IntPtr h) { PostMessage(h, 0x0010, IntPtr.Zero, IntPtr.Zero); }
  // Rueckfrage von pds (z. B. "letzten Benutzer schliessen?", "wirklich beenden?"): nach vorne holen, Eingabe = vorausgewaehlter Knopf
  public static bool PressEnter(IntPtr h) {
    if (!FrontWin(h)) return false;
    System.Threading.Thread.Sleep(250);
    if (GetForegroundWindow() != h) return false;
    Tap(0x0D);
    return true;
  }
  // Ja/Nein-Rueckfrage von pds mit "Ja" beantworten - unabhaengig davon, welcher Knopf vorausgewaehlt ist:
  // Alt+J (das J in "Ja" ist unterstrichen); ist die Frage danach noch offen: Umschalt+Tab auf "Ja" und Leertaste
  public static bool PressYes(IntPtr h) {
    if (!FrontWin(h)) return false;
    System.Threading.Thread.Sleep(250);
    if (GetForegroundWindow() != h) return false;
    Down(0x12); Tap(0x4A); Up(0x12);
    System.Threading.Thread.Sleep(700);
    if (IsWindow(h) && IsWindowVisible(h) && GetForegroundWindow() == h) { Combo(0x10, 0x09); System.Threading.Thread.Sleep(120); Tap(0x20); }
    return true;
  }
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  public static string TypeLogin(IntPtr h, string user, string pw) {
    if (!FrontWin(h)) return "nicht nach vorne";
    System.Threading.Thread.Sleep(350);
    if (GetForegroundWindow() != h) return "nicht vorne";
    Combo(0x11, 0x41); TypeText(user);       // Cursor steht im Benutzerfeld: Strg+A, Benutzername
    if (GetForegroundWindow() != h) return "Fokus verloren";
    Tap(0x09);                               // Tab ins Passwortfeld
    Combo(0x11, 0x41); TypeText(pw);
    if (GetForegroundWindow() != h) return "Fokus verloren";
    System.Threading.Thread.Sleep(150);
    Tap(0x0D);                               // Eingabe = Anmelden
    return "";
  }

  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  public static uint Pid(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
  public static string Title(IntPtr h) { var sb = new StringBuilder(512); GetWindowText(h, sb, 512); return sb.ToString(); }
  public static int[] Size(IntPtr h) { RECT r; GetWindowRect(h, out r); return new int[] { r.R - r.L, r.B - r.T }; }
  public static List<IntPtr> Visible() {
    var l = new List<IntPtr>();
    EnumWindows((h, p) => { if (IsWindowVisible(h)) l.Add(h); return true; }, IntPtr.Zero);
    return l;
  }
}
'@

$me = [Diagnostics.Process]::GetCurrentProcess().SessionId
$done = New-Object 'System.Collections.Generic.HashSet[long]'
try { foreach ($h in [PvbWin]::Visible()) { [void]$done.Add($h.ToInt64()) } } catch {}   # Helfer neu gestartet: schon offene Fenster nicht nochmal maximieren
$script:queue = New-Object System.Collections.ArrayList
$script:lastDone = $null
$script:filesProc = $null
$DateienPs = Join-Path $PSScriptRoot 'pvb-dateien.ps1'
$CmdFile = Join-Path $env:TEMP 'pvb-dateien.cmd.txt'

# --- pds-Fenster ---
function PdsWindows {
  $pids = @(Get-Process javaw | Where-Object { $_.SessionId -eq $me } | ForEach-Object { [uint32]$_.Id })
  if (-not $pids.Count) { return @() }
  @([PvbWin]::Visible() | Where-Object { ($pids -contains [PvbWin]::Pid($_)) -and ([PvbWin]::GetWindowTextLength($_) -gt 0) })
}
# Nur das eigentliche pds-Hauptfenster: hat Maximieren-Knopf und Rahmen, keinen Besitzer,
# ist kein Anmeldefenster (Titel) und nicht klein wie ein Dialog
function Maximizable($h) {
  $s = [PvbWin]::GetWindowLong($h, -16)
  if ((($s -band 0x10000) -eq 0) -or (($s -band 0x40000) -eq 0)) { return $false }
  if ([PvbWin]::GetWindow($h, 4) -ne [IntPtr]::Zero) { return $false }
  if ([PvbWin]::Title($h) -match '(?i)anmeld|login|log in|passwort|kennwort|sign in') { return $false }
  if ([PvbWin]::IsZoomed($h)) { return $true }
  $z = [PvbWin]::Size($h)
  ($z[0] -ge 700) -and ($z[1] -ge 500)
}
# nur das pds-Hauptfenster ("pds Software [...]") und nur einmal - andere Fenster (z. B. Suche) und spaeteres Verkleinern bleiben unangetastet
# Weitere grosse Fenster (z. B. Telefon), die neben dem Hauptfenster aufgehen, bleiben wie pds sie oeffnet.
function AutoMax {
  $all = @(PdsWindows)
  foreach ($h in $all) {
    if (-not $done.Add($h.ToInt64())) { continue }
    if (-not (Maximizable $h)) { [void]$done.Remove($h.ToInt64()); continue }      # (noch) kein grosses Fenster: spaeter nochmal ansehen
    if ([PvbWin]::Title($h) -notmatch '^pds Software') { continue }
    if ([PvbWin]::Title($h) -match '(?i)telefon') { continue }
    $others = @($all | Where-Object { ($_ -ne $h) -and (Maximizable $_) })
    if ($others.Count) { HLog ('Fenster nicht maximiert (Hauptfenster ist schon offen): "' + [PvbWin]::Title($h) + '"'); continue }
    if (-not [PvbWin]::IsZoomed($h)) { [void][PvbWin]::ShowWindow($h, 3); HLog ('pds-Hauptfenster maximiert: "' + [PvbWin]::Title($h) + '"') }
  }
}
function Status {
  $w = @(PdsWindows)
  $m = @($w | Where-Object { Maximizable $_ })
  $z = @($m | Where-Object { [PvbWin]::IsZoomed($_) })
  $list = @($w | ForEach-Object { $sz = [PvbWin]::Size($_); @{ title = [PvbWin]::Title($_); w = $sz[0]; h = $sz[1]; max = [PvbWin]::IsZoomed($_); main = [bool](Maximizable $_) } })
  $busy = @('wait', 'typing', 'sent') -contains $script:lg.state
  @{ helper = $true; version = $Version; pds = ($w.Count -gt 0); ready = (($w.Count -gt 0) -and (($m.Count -eq 0) -or ($z.Count -gt 0)) -and -not ($busy -and $m.Count -eq 0));
     login = @{ set = [bool](Test-Path -LiteralPath $LoginFile); state = $script:lg.state; err = $script:lg.err; log = @(LogTail) };
     ablage = [bool](Test-Path -LiteralPath (Ablage)); files = [bool](Test-Path -LiteralPath $DateienPs); windows = $list; fileserr = (FilesErr) }
}

# Letzte Fehlermeldung des Dateifensters (die App zeigt sie bei "pds-Helfer testen")
function FilesErr {
  $e = Join-Path $env:TEMP 'pvb-dateien-fehler.txt'
  if (-not (Test-Path -LiteralPath $e)) { return '' }
  $t = [string](Get-Content -LiteralPath $e -Raw)
  if ($t.Length -gt 900) { $t = $t.Substring(0, 900) }
  $t
}

# --- Ordner ---
function Ablage { if (Test-Path -LiteralPath 'B:\') { 'B:\' } else { '\\tsclient\Board' } }
function Folder($f) {
  switch ($f) {
    'ablage'    { return (Ablage) }
    'mac'       { return (Join-Path (Ablage) 'Download') }
    'dokumente' { return [Environment]::GetFolderPath('MyDocuments') }
    'downloads' { return (Join-Path $env:USERPROFILE 'Downloads') }
    'desktop'   { return [Environment]::GetFolderPath('Desktop') }
  }
  $null
}

# --- Eigenes Dateifenster (pvb-dateien.ps1); laeuft es schon, bekommt es den Befehl ueber eine kleine Datei ---
function FilesAlive { [bool]($script:filesProc -and -not $script:filesProc.HasExited) }
function OpenFiles($key, $sel) {
  if (FilesAlive) { Set-Content -LiteralPath $CmdFile -Value ('open|' + $key + '|' + $sel) -Encoding UTF8; return }
  Remove-Item -LiteralPath $CmdFile
  $a = '-NoProfile -NonInteractive -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $DateienPs + '" -Ordner ' + $key
  if ($sel) { $a += ' -Markieren "' + $sel + '"' }
  $script:filesProc = Start-Process powershell.exe -ArgumentList $a -WindowStyle Hidden -PassThru
}
function CloseFiles { if (FilesAlive) { Set-Content -LiteralPath $CmdFile -Value 'close' -Encoding UTF8 } }

# --- Dateien, die gerade vom Mac kommen (Guacamole laedt sie nach B:\) ---
function CheckPending {
  if (-not $script:queue.Count) { return }
  $open = $false
  foreach ($p in @($script:queue)) {
    if ($p.done) { continue }
    $file = Join-Path (Ablage) $p.name
    if (Test-Path -LiteralPath $file) {
      $s = (Get-Item -LiteralPath $file).Length
      if ($s -eq $p.size) { $p.stable = $p.stable + 1 } else { $p.size = $s; $p.stable = 0 }
      if ((($p.want -gt 0) -and ($s -ge $p.want) -and ($p.stable -ge 1)) -or (($p.want -le 0) -and ($p.stable -ge 2))) { $p.done = $true; $p.at = Get-Date; $script:lastDone = $p.name }
    }
    if (-not $p.done) {
      if ((Get-Date) -gt $p.until) { $p.done = $true; $p.lost = $true; $p.at = Get-Date } else { $open = $true }
    }
  }
  if (-not $open -and $script:lastDone) { OpenFiles 'ablage' $script:lastDone; $script:lastDone = $null }
  foreach ($p in @($script:queue)) { if ($p.done -and $p.at -and ((Get-Date) - $p.at).TotalSeconds -gt 60) { $script:queue.Remove($p) } }
}

# --- Automatische pds-Anmeldung ---
$script:lg = @{ h = 0; seen = $null; tried = @{}; state = 'idle'; err = ''; sentAt = $null; block = [DateTime]::MinValue }
$script:lcache = @{ t = [DateTime]::MinValue; v = $null }
function LoadLogin {
  if (-not (Test-Path -LiteralPath $LoginFile)) { $script:lcache.v = $null; return $null }
  $t = (Get-Item -LiteralPath $LoginFile).LastWriteTimeUtc
  if ($t -ne $script:lcache.t) { $script:lcache.t = $t; $script:lcache.v = Import-Clixml -LiteralPath $LoginFile; $script:lg.block = [DateTime]::MinValue; $script:lg.tried = @{} }
  $script:lcache.v
}
# Anmeldefenster: javaw-Fenster dieser Sitzung, kein Hauptfenster, ungefaehr dialoggross (auch ohne Titel)
$script:diagAt = [DateTime]::MinValue
function LoginWindow {
  $procs = @(Get-Process | Where-Object { $_.SessionId -eq $me -and $_.ProcessName -match '^(javaw?|pds.*)$' })
  $pids = @($procs | ForEach-Object { [uint32]$_.Id })
  if (-not $pids.Count) { return $null }
  $c = $null; $seen = @()
  foreach ($h in [PvbWin]::Visible()) {
    if (-not ($pids -contains [PvbWin]::Pid($h))) { continue }
    $z = [PvbWin]::Size($h)
    $seen += ('"' + [PvbWin]::Title($h) + '" ' + $z[0] + 'x' + $z[1])
    if (Maximizable $h) { return $null }
    if (-not $c -and $z[0] -ge 300 -and $z[0] -le 1000 -and $z[1] -ge 350 -and $z[1] -le 1100) { $c = $h }
  }
  if (-not $c -and $seen.Count -and ((Get-Date) - $script:diagAt).TotalSeconds -gt 60) { $script:diagAt = Get-Date; HLog ('pds-Fenster, aber keins passt als Anmeldung: ' + ($seen -join ', ')) }
  $c
}
# Rueckfrage-Fenster von pds: sichtbar, kein Hauptfenster, nicht das Anmeldefenster
function PdsDialog($skip) {
  $pids = @(Get-Process | Where-Object { $_.SessionId -eq $me -and $_.ProcessName -match '^(javaw?|pds.*)$' } | ForEach-Object { [uint32]$_.Id })
  if (-not $pids.Count) { return $null }
  foreach ($h in [PvbWin]::Visible()) {
    if (-not ($pids -contains [PvbWin]::Pid($h))) { continue }
    if ($skip -and $h.ToInt64() -eq $skip) { continue }
    if (Maximizable $h) { continue }
    $z = [PvbWin]::Size($h)
    if ($z[0] -ge 150 -and $z[1] -ge 80) { return $h }
  }
  $null
}
function AutoLogin {
  $cfg = LoadLogin
  if (-not $cfg -or -not $cfg.Auto) {
    if ($script:lg.state -ne 'off') { HLog ($(if (-not $cfg) { 'Keine Anmeldung hinterlegt' } else { 'Automatisch anmelden ist aus' })) }
    $script:lg.state = 'off'; return
  }
  if ($script:lg.state -eq 'off') { $script:lg.state = 'idle'; HLog ('Anmeldung hinterlegt fuer ' + $cfg.User) }
  $h = LoginWindow; $k = if ($h) { $h.ToInt64() } else { 0 }
  if ($script:lg.state -eq 'sent') {
    if (-not $script:lg.dlg -and ((Get-Date) - $script:lg.sentAt).TotalSeconds -ge 1.5) {   # pds fragt nach (z. B. letzten Benutzer schliessen) - mit dem vorausgewaehlten Ja bestaetigen
      $d = PdsDialog $script:lg.h
      if ($d) {
        $script:lg.dlg = $true; $z = [PvbWin]::Size($d)
        $ok = [PvbWin]::PressYes($d)
        HLog ('Rueckfrage von pds "' + [PvbWin]::Title($d) + '" ' + $z[0] + 'x' + $z[1] + ' mit Ja beantwortet: ' + $ok)
        $script:lg.sentAt = Get-Date; return
      }
    }
    if ($k -ne $script:lg.h) { $script:lg.state = 'ok'; $script:lg.err = ''; HLog 'Anmeldefenster ist zu - angemeldet'; return }
    if (((Get-Date) - $script:lg.sentAt).TotalSeconds -gt 15) {
      $script:lg.state = 'failed'; $script:lg.err = 'pds hat die Anmeldung nicht angenommen - bitte selbst anmelden und die hinterlegten Daten pr' + [char]0xFC + 'fen.'
      $script:lg.block = (Get-Date).AddMinutes(30); HLog 'Anmeldefenster nach 15 s noch offen - pds hat die Anmeldung nicht angenommen'
    }
    return
  }
  if (-not $k) { if ($script:lg.state -ne 'failed') { $script:lg.state = 'idle' }; $script:lg.h = 0; return }
  if ((Get-Date) -lt $script:lg.block -or $script:lg.tried.ContainsKey($k)) { return }
  if ($k -ne $script:lg.h) { $z = [PvbWin]::Size($h); HLog ('Anmeldefenster gefunden: "' + [PvbWin]::Title($h) + '" ' + $z[0] + 'x' + $z[1]); $script:lg.h = $k; $script:lg.seen = Get-Date; $script:lg.state = 'wait'; return }
  if (((Get-Date) - $script:lg.seen).TotalSeconds -lt 2) { return }
  $script:lg.tried[$k] = $true; $script:lg.state = 'typing'; $script:lg.dlg = $false
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($cfg.Pass)
  try { $res = [PvbWin]::TypeLogin($h, [string]$cfg.User, [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
  if ($res) { $script:lg.state = 'failed'; $script:lg.err = 'Automatische Anmeldung abgebrochen (' + $res + ') - bitte selbst anmelden.'; HLog ('Eintippen abgebrochen: ' + $res) }
  else { $script:lg.state = 'sent'; $script:lg.sentAt = Get-Date; $script:lg.err = ''; HLog ('Benutzername und Passwort eingetragen, Anmelden gedrueckt') }
}

# --- Befehle ---
function Command($cmd, $q) {
  switch ($cmd) {
    'status' { return (Status) }
    'max' {
      $n = 0
      foreach ($h in PdsWindows) { if (Maximizable $h) { [void][PvbWin]::ShowWindow($h, 3); [void]$done.Add($h.ToInt64()); $n++ } }
      return @{ ok = $true; count = $n }
    }
    'explorer' {
      $f = [string]$q['f']; $p = Folder $f
      if (-not $p) { return @{ error = 'unknown' } }
      if (-not (Test-Path -LiteralPath $DateienPs)) { return @{ error = 'nofiles' } }
      if ($f -eq 'mac' -and (Test-Path -LiteralPath (Ablage)) -and -not (Test-Path -LiteralPath $p)) { New-Item -ItemType Directory -Path $p | Out-Null }
      if (-not (Test-Path -LiteralPath $p)) { if ($f -eq 'ablage' -or $f -eq 'mac') { return @{ error = 'noablage' } } else { return @{ error = 'nofolder' } } }
      OpenFiles $f ''
      return @{ ok = $true }
    }
    'explorer-close' { CloseFiles; return @{ ok = $true } }
    'pds-close' {
      $mains = @(PdsWindows | Where-Object { Maximizable $_ })
      if (-not $mains.Count) { return @{ ok = $true; open = $false } }
      HLog 'pds wird beendet (VM faehrt herunter)'
      foreach ($h in $mains) { [PvbWin]::CloseWin($h) }
      $pressed = @{}; $t0 = Get-Date
      while (((Get-Date) - $t0).TotalSeconds -lt 20) {
        Start-Sleep -Milliseconds 400
        if (-not @(PdsWindows).Count) { HLog 'pds ist beendet'; return @{ ok = $true; open = $true } }
        $d = PdsDialog 0
        if ($d -and -not $pressed.ContainsKey($d.ToInt64())) { $pressed[$d.ToInt64()] = $true; $ok = [PvbWin]::PressYes($d); HLog ('Rueckfrage beim Beenden "' + [PvbWin]::Title($d) + '" bestaetigt: ' + $ok) }
      }
      HLog 'pds hat sich nach 20 s nicht beendet'
      return @{ ok = $false; open = $true }
    }
    'login-setup' {
      Start-Process powershell.exe -ArgumentList ('-NoProfile -NonInteractive -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $PSCommandPath + '" -Einrichten') -WindowStyle Hidden
      return @{ ok = $true }
    }
    'pending' {
      return @{ items = @($script:queue | ForEach-Object { @{ name = $_.name; size = [long][Math]::Max(0, $_.size); done = [bool]$_.done; lost = [bool]$_.lost } }) }
    }
    'select' {
      $n = [string]$q['name']
      if (-not $n -or $n -ne [IO.Path]::GetFileName($n) -or $n.IndexOfAny([IO.Path]::GetInvalidFileNameChars()) -ge 0) { return @{ error = 'badname' } }
      $want = [long]0; [void][long]::TryParse([string]$q['size'], [ref]$want)
      foreach ($p in @($script:queue)) { if ($p.name -eq $n) { $script:queue.Remove($p) } }
      [void]$script:queue.Add(@{ name = $n; want = $want; until = (Get-Date).AddMinutes(30); size = -1; stable = 0; done = $false; lost = $false; at = $null })
      return @{ ok = $true }
    }
  }
  @{ error = 'unknown' }
}

function Handle($c) {
  try {
    $c.ReceiveTimeout = 2000; $c.SendTimeout = 2000
    $st = $c.GetStream(); $r = New-Object IO.StreamReader($st, [Text.Encoding]::ASCII)
    $line = [string]$r.ReadLine()
    while ($true) { $x = $r.ReadLine(); if ($null -eq $x -or $x -eq '') { break } }
    $code = 200
    if ($line -match '^GET /([a-z\-]*)(\?(\S*))? HTTP') {
      $cmd = $Matches[1]; $qs = $Matches[3]; $q = @{}
      if ($qs) { foreach ($kv in $qs.Split('&')) { $p = $kv.Split('=', 2); if ($p.Count -eq 2) { $q[$p[0]] = [Uri]::UnescapeDataString($p[1].Replace('+', ' ')) } } }
      $res = Command $cmd $q
    } else { $code = 400; $res = @{ error = 'unknown' } }
    $body = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $res -Compress -Depth 5))
    $head = [Text.Encoding]::ASCII.GetBytes("HTTP/1.1 $code OK`r`nContent-Type: application/json; charset=utf-8`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n")
    $st.Write($head, 0, $head.Length); $st.Write($body, 0, $body.Length); $st.Flush()
  } catch {} finally { $c.Close() }
}

# --- Hauptschleife: nur ein Helfer pro Sitzung (Port belegt = laeuft schon) ---
$l = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Any, $Port)
try { $l.Start() } catch { exit }
HLog ('Helfer ' + $Version + ' gestartet' + $(if ([type]::GetType('PvbWin') -or ('PvbWin' -as [type])) { '' } else { ' - FEHLER: Fensterfunktionen fehlen' }))
$tick = [DateTime]::MinValue
$self = (Get-Item -LiteralPath $PSCommandPath).LastWriteTimeUtc; $selfTick = Get-Date
while ($true) {
  if (((Get-Date) - $selfTick).TotalSeconds -ge 3) {   # Datei ersetzt (Update)? Dann mit der neuen Fassung neu starten
    $selfTick = Get-Date
    $t = (Get-Item -LiteralPath $PSCommandPath).LastWriteTimeUtc
    if ($t -ne $self) {
      Start-Sleep -Seconds 1; $l.Stop()
      Start-Process powershell.exe -ArgumentList ('-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $PSCommandPath + '"') -WindowStyle Hidden
      exit
    }
  }
  if ($l.Pending()) { Handle ($l.AcceptTcpClient()) } else { Start-Sleep -Milliseconds 150 }
  if (((Get-Date) - $tick).TotalMilliseconds -ge 1000) { $tick = Get-Date; AutoMax; CheckPending; AutoLogin }
}
