' pds-start.vbs  (C:\PDS-Start\pds-start.vbs) - Start von pds als RemoteApp fuer PV-Board
' 1. umgeleitete Mac-Ordner als Laufwerke verbinden (Windows App: M: N: O:, Guacamole: B:)
' 2. PV-Board-Helfer unsichtbar starten (pds auf volle Groesse, Explorer, Dateien vom/zum Mac)
' 3. pds starten - aber nur, wenn es nicht schon mit Fenster laeuft; Reste ohne Fenster vorher beenden
Option Explicit
Dim sh, fso, net, i, m, p, maps
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
Set net = CreateObject("WScript.Network")

Const PDS_DIR = "C:\Program Files (x86)\PDS\pds Software Client"
Const PDS_URL = "https://10551-01.pdscloud.de:443/pds"
Const HELFER = "C:\PDS-Start\pvb-helfer.ps1"

' --- 1. Laufwerke ---
maps = Array("M:|\\tsclient\Downloads", "N:|\\tsclient\Desktop", "O:|\\tsclient\Documents", "B:|\\tsclient\Board")
For i = 1 To 10                      ' max. 5 Sekunden warten, bis die umgeleiteten Ordner da sind
  If IrgendeinOrdner() Then Exit For
  WScript.Sleep 500
Next
For Each m In maps
  p = Split(m, "|")
  If fso.FolderExists(p(1)) Then
    If fso.DriveExists(p(0)) Then
      If Not fso.GetDrive(p(0)).IsReady Then sh.Run "cmd /c net use " & p(0) & " /delete /y", 0, True
    End If
    If Not fso.DriveExists(p(0)) Then sh.Run "cmd /c net use " & p(0) & " """ & p(1) & """ /persistent:no", 0, True
  End If
Next

' --- 2. Helfer (beendet sich selbst, wenn er in dieser Sitzung schon laeuft) ---
If fso.FileExists(HELFER) Then
  sh.Run "powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & HELFER & """", 0, False
End If

' --- 3. pds ---
' Beim Wiederverbinden laeuft pds meist schon: dann nichts tun. Das Fenster ist direkt nach dem Verbinden
' manchmal kurz nicht zu erkennen - deshalb bis zu 20 s nachsehen, bevor ein pds ohne Fenster beendet wird.
If JavawLaeuft() Then
  For i = 1 To 20
    If PdsFenster() Or HelferSiehtPds() Then WScript.Quit
    WScript.Sleep 1000
  Next
  BeendeReste
End If
sh.CurrentDirectory = PDS_DIR
sh.Run """" & PDS_DIR & "\pdsjre\bin\javaw.exe"" -jar pdslauncher.jar " & PDS_URL, 1, False
WScript.Quit

Function IrgendeinOrdner()
  Dim x
  IrgendeinOrdner = False
  For Each x In maps
    If fso.FolderExists(Split(x, "|")(1)) Then IrgendeinOrdner = True
  Next
End Function

' Hat pds schon ein sichtbares Fenster? (Fenstertitel ungleich N/A bzw. "Nicht zutreffend")
Function PdsFenster()
  Dim tmp, f, line, t, titel
  PdsFenster = False
  tmp = sh.ExpandEnvironmentStrings("%TEMP%") & "\pvb-tasks.txt"
  sh.Run "cmd /c tasklist /v /fo csv /nh /fi ""imagename eq javaw.exe"" /fi ""username eq " & net.UserDomain & "\" & net.UserName & """ > """ & tmp & """", 0, True
  If Not fso.FileExists(tmp) Then Exit Function
  Set f = fso.OpenTextFile(tmp, 1)
  Do While Not f.AtEndOfStream
    line = f.ReadLine
    If InStr(1, line, "javaw.exe", 1) > 0 Then
      t = Split(line, """,""")
      If UBound(t) >= 8 Then
        titel = Trim(Replace(t(UBound(t)), """", ""))
        If titel <> "" And titel <> "N/A" And titel <> "Nicht zutreffend" Then PdsFenster = True
      End If
    End If
  Loop
  f.Close
End Function

' Laeuft ein pds (javaw) des Benutzers?
Function JavawLaeuft()
  Dim wmi, pr, u, d
  JavawLaeuft = False
  Set wmi = GetObject("winmgmts:\\.\root\cimv2")
  For Each pr In wmi.ExecQuery("SELECT * FROM Win32_Process WHERE Name='javaw.exe'")
    If pr.GetOwner(u, d) = 0 Then
      If LCase(u) = LCase(net.UserName) Then JavawLaeuft = True
    End If
  Next
End Function

' Der Helfer sieht die Fenster dieser Sitzung zuverlaessiger als tasklist: meldet er ein pds-Fenster?
Function HelferSiehtPds()
  Dim x
  HelferSiehtPds = False
  On Error Resume Next
  Set x = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  x.setTimeouts 1000, 1000, 1500, 1500
  x.Open "GET", "http://127.0.0.1:8091/status", False
  x.Send
  If Err.Number = 0 Then
    If x.Status = 200 Then
      If InStr(1, Replace(x.responseText, " ", ""), """pds"":true", 1) > 0 Then HelferSiehtPds = True
    End If
  End If
  Err.Clear
  On Error GoTo 0
End Function

' pds-Reste ohne Fenster (z. B. nach getrennter Sitzung) beenden
Sub BeendeReste()
  Dim wmi, pr, u, d
  Set wmi = GetObject("winmgmts:\\.\root\cimv2")
  For Each pr In wmi.ExecQuery("SELECT * FROM Win32_Process WHERE Name='javaw.exe'")
    If pr.GetOwner(u, d) = 0 Then
      If LCase(u) = LCase(net.UserName) Then pr.Terminate
    End If
  Next
  WScript.Sleep 500
End Sub
