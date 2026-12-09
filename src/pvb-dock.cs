// PV-Board: pds-Fenster in die App einpassen (Windows). C# 5, nur ASCII.
// Wird von der App einmal zu pvb-dock-<hash>.exe kompiliert und ueber stdin/stdout gesteuert.
// Befehle (je Zeile): app <hwnd> <leisteDip> | dock | undock | notitle 0|1 | front | scan | login <b64 user> <b64 passwort> | close | exit
// Meldungen: state main|login|none <hwnd> <titel> | fg | min | login ok|<grund> | closed ok|<grund> | log <text>
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class PvbDock {
  delegate bool EnumProc(IntPtr h, IntPtr p);
  delegate void WinEventProc(IntPtr hook, uint ev, IntPtr h, int obj, int child, uint thread, uint time);
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr wParam, lParam; public uint time; public POINT pt; }

  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder b, int n);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref POINT p);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr h, int i, int v);
  [DllImport("user32.dll", SetLastError = true)] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern void keybd_event(byte v, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint a, uint b, IntPtr mod, WinEventProc f, uint pid, uint tid, uint fl);
  [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);
  [DllImport("user32.dll")] static extern bool TranslateMessage(ref MSG m);
  [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref MSG m);
  [DllImport("user32.dll")] static extern UIntPtr SetTimer(IntPtr h, UIntPtr id, uint ms, IntPtr f);
  [DllImport("user32.dll")] static extern bool PostThreadMessage(uint tid, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern void PostQuitMessage(int c);
  [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int size);

  const uint SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOZORDER = 0x4, SWP_NOACTIVATE = 0x10, SWP_FRAMECHANGED = 0x20, SWP_NOOWNERZORDER = 0x200;
  const int GWL_STYLE = -16, WS_CAPTION = 0x00C00000, WS_THICKFRAME = 0x00040000, WS_MAXIMIZEBOX = 0x00010000;
  const uint WM_TIMER = 0x113, WM_APP = 0x8000;

  static readonly object lk = new object();
  static readonly Queue<string> q = new Queue<string>();
  static uint mainTid;
  static IntPtr app = IntPtr.Zero, pds = IntPtr.Zero, login = IntPtr.Zero, lastFg = IntPtr.Zero;
  static int barDip = 44, origStyle = 0, scanCount = 0;
  static bool docked = false, noTitle = false, styled = false, minByUs = false, busy = false, quit = false;
  static string lastState = "";
  static readonly Dictionary<uint, string> pname = new Dictionary<uint, string>();
  static WinEventProc hookFn;
  static bool moveHook = false, debug = false;
  static int placeLog = 0, settleTick = 0;
  static DateTime settleUntil = DateTime.MinValue;   // nach dem Erscheinen von pds: eine Weile immer wieder einpassen (pds aendert beim Start selbst seine Groesse)                   // nach "dock" die naechsten Versuche ins Protokoll der App schreiben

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
  // vorne ist das Anmeldefenster oder ein anderes Fenster desselben Programms (z. B. Vorschlagsliste beim Benutzernamen)
  static bool FgOk(IntPtr h) {
    IntPtr fg = GetForegroundWindow(); if (fg == h) return true;
    uint a, b; GetWindowThreadProcessId(fg, out a); GetWindowThreadProcessId(h, out b);
    return a != 0 && a == b;
  }
  public static string TypeLogin(IntPtr h, string user, string pw) {
    if (!FrontWin(h)) return "nicht nach vorne";
    System.Threading.Thread.Sleep(350);
    if (!FgOk(h)) return "nicht vorne";
    Combo(0x11, 0x41); TypeText(user);       // Cursor steht im Benutzerfeld: Strg+A, Benutzername
    if (!FgOk(h)) return "Fokus verloren";
    System.Threading.Thread.Sleep(250);
    if (GetForegroundWindow() != h) { Tap(0x1B); System.Threading.Thread.Sleep(150); }   // offene Vorschlagsliste mit Esc schliessen
    Tap(0x09);                               // Tab ins Passwortfeld
    Combo(0x11, 0x41); TypeText(pw);
    if (!FgOk(h)) return "Fokus verloren";
    System.Threading.Thread.Sleep(150);
    Tap(0x0D);                               // Eingabe = Anmelden
    return "";
  }
  static bool FrontWin(IntPtr h) { return Front(h); }
  // Rueckfrage von pds mit "Ja" beantworten: Alt+J; ist danach noch offen (z. B. "Nein" vorausgewaehlt), Umschalt+Tab und Leertaste
  static bool PressYes(IntPtr h) {
    if (!Front(h)) { Thread.Sleep(200); if (!Front(h)) return false; }
    Thread.Sleep(250);
    if (GetForegroundWindow() != h) return false;
    Down(0x12); Tap(0x4A); Up(0x12);
    Thread.Sleep(700);
    if (IsWindow(h) && IsWindowVisible(h) && GetForegroundWindow() == h) { Combo(0x10, 0x09); Thread.Sleep(120); Tap(0x20); }
    return true;
  }
  // pds sauber beenden (App wird geschlossen): Fenster schliessen, Rueckfragen mit Ja beantworten, bis kein pds-Fenster mehr offen ist
  static string ClosePds() {
    Scan();
    IntPtr target = pds != IntPtr.Zero ? pds : login;
    if (target == IntPtr.Zero) return "nicht offen";
    uint ppid; GetWindowThreadProcessId(target, out ppid);
    Release(); docked = false;
    Out("log Beenden: pds-Fenster \"" + Clean(Title(target)) + "\" wird geschlossen");
    PostMessage(target, 0x10, IntPtr.Zero, IntPtr.Zero);
    HashSet<long> pressed = new HashSet<long>();
    DateTime t0 = DateTime.Now;
    while ((DateTime.Now - t0).TotalSeconds < 20) {
      Thread.Sleep(400);
      IntPtr d = IntPtr.Zero; bool any = false;
      EnumWindows(delegate (IntPtr w, IntPtr l) {
        if (!IsWindowVisible(w)) return true;
        uint pid; GetWindowThreadProcessId(w, out pid);
        if (pid != ppid) return true;
        RECT r; GetWindowRect(w, out r);
        bool dlgSize = (r.R - r.L) >= 150 && (r.B - r.T) >= 80;
        if (Title(w).Length == 0 && !dlgSize) return true;
        any = true;
        if (w != target && dlgSize && d == IntPtr.Zero && !pressed.Contains(w.ToInt64())) d = w;
        return true;
      }, IntPtr.Zero);
      if (!any) { pds = IntPtr.Zero; login = IntPtr.Zero; return "ok"; }
      if (d != IntPtr.Zero) { pressed.Add(d.ToInt64()); bool ok = PressYes(d); Out("log Beenden: Rueckfrage \"" + Clean(Title(d)) + "\" mit Ja beantwortet: " + (ok ? "ja" : "nicht nach vorne")); }
    }
    return "nach 20 s noch offen";
  }

  static void Out(string s) { lock (lk) { try { Console.Out.WriteLine(s); Console.Out.Flush(); } catch { } } }
  static string Title(IntPtr h) { StringBuilder b = new StringBuilder(300); GetWindowTextW(h, b, 300); return b.ToString(); }
  static string Clean(string s) { return s.Replace("\r", " ").Replace("\n", " "); }

  static string Proc(uint pid) {
    string n;
    if (pname.TryGetValue(pid, out n)) return n;
    n = "";
    try { n = Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant(); } catch { }
    if (pname.Count > 400) pname.Clear();
    pname[pid] = n;
    return n;
  }
  static bool IsPdsProc(string n) { return n == "javaw" || n == "java" || (n.Contains("pds") && !n.Contains("pv-board") && !n.Contains("pvb")); }
  static bool LoginTitle(string t) { string l = t.ToLowerInvariant(); return l.Contains("anmeld") || l.Contains("login") || l.Contains("passwort") || l.Contains("password"); }

  // pds-Hauptfenster und Anmeldefenster suchen
  static void Scan() {
    if (pds != IntPtr.Zero && (!IsWindow(pds) || !IsWindowVisible(pds))) {   // geschlossen oder nur versteckt (z. B. Ladefenster von pds): neu suchen
      if (IsWindow(pds)) Out("log pds-Fenster ist unsichtbar geworden - suche das neue");
      pds = IntPtr.Zero; styled = false; minByUs = false;
    }
    IntPtr best = IntPtr.Zero, cand = IntPtr.Zero, lg = IntPtr.Zero;
    if (pds == IntPtr.Zero) {
      EnumWindows(delegate (IntPtr w, IntPtr l) {
        if (!IsWindowVisible(w) || w == app) return true;
        string t = Title(w);
        uint pid; GetWindowThreadProcessId(w, out pid);
        string pn = Proc(pid);
        bool byTitle = t.StartsWith("pds Software", StringComparison.OrdinalIgnoreCase);
        if (!byTitle && !IsPdsProc(pn)) return true;
        bool owned = GetWindow(w, 4) != IntPtr.Zero;
        int st = GetWindowLong(w, GWL_STYLE);
        RECT r; GetWindowRect(w, out r);
        if (t.Length == 0) {                       // ohne Titel: nur ein dialoggrosses Fenster kann die Anmeldung sein
          int ww = r.R - r.L, hh = r.B - r.T;
          if (lg == IntPtr.Zero && ww >= 300 && ww <= 1000 && hh >= 350 && hh <= 1100) lg = w;
          return true;
        }
        bool big = IsIconic(w) || IsZoomed(w) || (r.R - r.L >= 700 && r.B - r.T >= 500);
        bool main = !owned && !LoginTitle(t) && big && (st & WS_MAXIMIZEBOX) != 0 && (st & WS_THICKFRAME) != 0;
        if (main && byTitle && best == IntPtr.Zero) best = w;
        else if (main && cand == IntPtr.Zero) cand = w;
        else if (!main && lg == IntPtr.Zero) lg = w;
        return true;
      }, IntPtr.Zero);
      pds = best != IntPtr.Zero ? best : cand;
      if (pds != IntPtr.Zero) Out("log pds-Hauptfenster: \"" + Clean(Title(pds)) + "\"");
      if (pds != IntPtr.Zero) {
        settleUntil = DateTime.Now.AddSeconds(15); settleTick = 0;
        origStyle = GetWindowLong(pds, GWL_STYLE); ApplyStyle();
        if (app != IntPtr.Zero) {
          Place(true);
          if (docked) { Raise(); Front(pds); }
          else { Below(); if (GetForegroundWindow() == pds && !IsIconic(app)) Front(app); }   // neu geoeffnetes pds nicht ueber das Board legen
        }
        lastFg = GetForegroundWindow();
      }
    }
    login = pds == IntPtr.Zero ? lg : IntPtr.Zero;
    string s = pds != IntPtr.Zero ? "main " + pds.ToInt64() + " " + Clean(Title(pds)) : login != IntPtr.Zero ? "login " + login.ToInt64() + " " + Clean(Title(login)) : "none 0";
    string key = s.Split(' ')[0] + " " + s.Split(' ')[1];
    if (key != lastState) { lastState = key; Out("state " + s); }
  }

  static void ApplyStyle() {
    if (pds == IntPtr.Zero) return;
    if (noTitle && !styled) {
      origStyle = GetWindowLong(pds, GWL_STYLE);
      SetWindowLong(pds, GWL_STYLE, origStyle & ~WS_CAPTION & ~WS_THICKFRAME);
      styled = true;
      SetWindowPos(pds, IntPtr.Zero, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
      Place(true);
    } else if (!noTitle && styled) {
      int cur = GetWindowLong(pds, GWL_STYLE);
      SetWindowLong(pds, GWL_STYLE, cur | (origStyle & (WS_CAPTION | WS_THICKFRAME)));
      styled = false;
      SetWindowPos(pds, IntPtr.Zero, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
      Place(true);
    }
  }

  // pds genau in den Inhaltsbereich der App legen (unter die Reiterleiste)
  static void Place(bool force) {
    if (pds == IntPtr.Zero || app == IntPtr.Zero || !IsWindow(app) || IsIconic(app) || IsIconic(pds)) return;
    if (cycleAt != DateTime.MinValue) return;
    if (IsZoomed(pds)) { ShowWindow(pds, 9); force = true; }
    RECT cr; if (!GetClientRect(app, out cr)) return;
    POINT p0 = new POINT(); if (!ClientToScreen(app, ref p0)) return;
    double scale = 1.0;
    try { uint d = GetDpiForWindow(app); if (d > 0) scale = d / 96.0; } catch { }
    int top = (int)Math.Round(barDip * scale);
    int x = p0.X, y = p0.Y + top, w = cr.R - cr.L, h = cr.B - cr.T - top;
    if (w < 50 || h < 50) return;
    RECT wr; GetWindowRect(pds, out wr);
    RECT fb; int il = 0, it = 0, ir = 0, ib = 0;
    try { if (DwmGetWindowAttribute(pds, 9, out fb, Marshal.SizeOf(typeof(RECT))) == 0) { il = fb.L - wr.L; it = fb.T - wr.T; ir = wr.R - fb.R; ib = wr.B - fb.B; } } catch { }
    if (il < 0 || il > 40) il = 0; if (it < 0 || it > 40) it = 0; if (ir < 0 || ir > 40) ir = 0; if (ib < 0 || ib > 40) ib = 0;
    int nx = x - il, ny = y - it, nw = w + il + ir, nh = h + it + ib;
    if (!force && wr.L == nx && wr.T == ny && wr.R - wr.L == nw && wr.B - wr.T == nh) return;
    bool okp = SetWindowPos(pds, IntPtr.Zero, nx, ny, nw, nh, SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOOWNERZORDER | (placeLog > 0 ? 0u : 0x4000u));
    if (debug || placeLog > 0) {
      int err = okp ? 0 : Marshal.GetLastWin32Error();
      RECT nr; GetWindowRect(pds, out nr);
      Out("log Andocken: Ziel " + nx + "," + ny + " " + nw + "x" + nh + " | vorher " + wr.L + "," + wr.T + " " + (wr.R - wr.L) + "x" + (wr.B - wr.T) + " | nachher " + nr.L + "," + nr.T + " " + (nr.R - nr.L) + "x" + (nr.B - nr.T) + " | " + (okp ? "ok" : "Fehler " + err) + (IsZoomed(pds) ? " | maximiert" : "") + " | DPI " + Math.Round(scale * 100) + "%");
      if (placeLog > 0) placeLog--;
    }
  }

  // liegt pds in der Fensterreihenfolge ueber der App? (sonst ist es hinter der App versteckt)
  static bool PdsAboveApp() {
    IntPtr w = app;
    for (int i = 0; i < 400; i++) { w = GetWindow(w, 3); if (w == IntPtr.Zero) return false; if (w == pds) return true; }
    return false;
  }
  static readonly IntPtr HWND_BOTTOM = new IntPtr(1), HWND_NOTOPMOST = new IntPtr(-2);
  static int zLog = 0;
  static bool Topmost(IntPtr h) { return (GetWindowLong(h, -20) & 0x8) != 0; }
  static void ZLog(string t) { if (zLog < 12) { zLog++; Out("log Reihenfolge: " + t); } }
  // pds ueber die App holen. Windows verbietet Hintergrundprogrammen oft, ein Fenster nach VORNE zu holen -
  // dann stattdessen die App direkt HINTER pds schieben (nach hinten schieben ist immer erlaubt).
  // wie ein Klick auf "Maximieren": pds kurz maximieren, nach ~0,5 s zurueckstellen und in den Tab legen -
  // danach ordnet pds seinen Inhalt ueber die ganze Breite an (nur im pds-Tab, weil Maximieren pds nach vorne holt)
  static DateTime cycleAt = DateTime.MinValue;
  static void MaxCycle() {
    if (pds == IntPtr.Zero || !docked || IsIconic(pds) || cycleAt != DateTime.MinValue) return;
    ShowWindow(pds, 3);
    cycleAt = DateTime.Now.AddMilliseconds(500);
  }
  static void CycleTick() {
    if (cycleAt == DateTime.MinValue || DateTime.Now < cycleAt) return;
    cycleAt = DateTime.MinValue;
    if (pds == IntPtr.Zero) return;
    if (IsZoomed(pds)) ShowWindow(pds, 9);
    Place(true);
    if (docked) Raise();
  }
  static DateTime frontAt = DateTime.MinValue;
  static bool appMoving = false;               // App wird gerade verschoben oder in der Groesse geaendert
  static void Raise() {
    if (pds == IntPtr.Zero) return;
    SetWindowPos(pds, IntPtr.Zero, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    // Die App wird NIE nach hinten geschoben (sonst kommt sie nicht mehr nach vorne). Klappt es nicht direkt,
    // pds aktiv nach vorne holen - hoechstens einmal pro Sekunde.
    if (app != IntPtr.Zero && !appMoving && (GetAsyncKeyState(0x01) & 0x8000) == 0 && !PdsAboveApp() && (DateTime.Now - frontAt).TotalMilliseconds > 1000) {
      frontAt = DateTime.Now;
      Front(pds);
      ZLog("pds nach vorne ging nicht direkt - aktiv nach vorne geholt: " + (PdsAboveApp() ? "ok" : "klappt nicht"));
    }
  }
  // pds hinter die App legen; klappt das nicht (z. B. "immer im Vordergrund"), ganz nach hinten
  static void Below() {
    if (pds == IntPtr.Zero || app == IntPtr.Zero) return;
    if (Topmost(pds)) { SetWindowPos(pds, HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE); ZLog("pds war 'immer im Vordergrund' - aufgehoben: " + !Topmost(pds)); }
    SetWindowPos(pds, app, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    if (PdsAboveApp()) {
      SetWindowPos(pds, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
      ZLog("pds hinter die App ging nicht direkt - ganz nach hinten gelegt: " + (PdsAboveApp() ? "klappt nicht" : "ok"));
    }
  }

  static bool Front(IntPtr h) {
    if (h == IntPtr.Zero) return false;
    if (IsIconic(h)) ShowWindow(h, 9);
    uint dummy; IntPtr fg = GetForegroundWindow();
    uint fgT = GetWindowThreadProcessId(fg, out dummy), tgT = GetWindowThreadProcessId(h, out dummy), me = GetCurrentThreadId();
    AttachThreadInput(me, fgT, true); AttachThreadInput(me, tgT, true);
    if (fg != h) { keybd_event(0x87, 0, 0, UIntPtr.Zero); keybd_event(0x87, 0, 2, UIntPtr.Zero); }   // F24: hebt die Vordergrund-Sperre auf, ohne wie Alt ein Fenstermenue zu oeffnen
    BringWindowToTop(h); SetForegroundWindow(h);
    AttachThreadInput(me, fgT, false); AttachThreadInput(me, tgT, false);
    lastFg = GetForegroundWindow();
    return lastFg == h;
  }

  // alles wieder so, wie pds es selbst hatte
  static void Release() {
    if (pds != IntPtr.Zero && IsWindow(pds)) {
      if (styled) { noTitle = false; ApplyStyle(); }
      if (minByUs && IsIconic(pds)) ShowWindow(pds, 9);
    }
    docked = false; minByUs = false;
  }

  static void Cmd(string line) {
    int k0 = 0; while (k0 < line.Length && !(line[k0] >= 'a' && line[k0] <= 'z')) k0++;   // unsichtbare Zeichen am Anfang (z. B. BOM) ueberspringen
    line = line.Substring(k0);
    string[] a = line.Trim().Split(new char[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
    if (a.Length == 0) return;
    switch (a[0]) {
      case "app":
        long hv; if (a.Length > 1 && long.TryParse(a[1], out hv)) app = new IntPtr(hv);
        int bd; if (a.Length > 2 && int.TryParse(a[2], out bd)) barDip = bd;
        if (!moveHook && app != IntPtr.Zero) { uint apid; GetWindowThreadProcessId(app, out apid); SetWinEventHook(0x800B, 0x800B, IntPtr.Zero, hookFn, apid, 0, 0); SetWinEventHook(0x000A, 0x000B, IntPtr.Zero, hookFn, apid, 0, 0); moveHook = true; }   // bewegt / Verschieben beginnt und endet   // nur Bewegungen der App
        Place(true); break;
      case "dock":
        docked = true; placeLog = 3; zLog = 0; Scan();
        if (pds == IntPtr.Zero) Out("log Andocken: kein pds-Hauptfenster gefunden");
        if (pds != IntPtr.Zero) { if (IsIconic(pds)) { ShowWindow(pds, 9); minByUs = false; } Place(true); Raise(); Front(pds); }
        break;
      case "undock":
        docked = false; zLog = 0; Below();
        Out("log Anderer Tab: pds " + (PdsAboveApp() ? "liegt noch UEBER der App" : "liegt hinter der App") + (Topmost(pds) ? " (immer im Vordergrund)" : ""));
        break;
      case "notitle":
        noTitle = a.Length > 1 && a[1] == "1"; ApplyStyle(); break;
      case "front":
        Scan(); if (pds != IntPtr.Zero) { if (docked) { Place(true); Raise(); } Front(pds); } else if (login != IntPtr.Zero) Front(login);
        break;
      case "debug":
        debug = true; Out("log app=" + app.ToInt64() + " pds=" + pds.ToInt64() + " docked=" + docked + " iconic=" + (app != IntPtr.Zero && IsIconic(app))); break;
      case "list":                                 // Diagnose: alle sichtbaren Fenster mit Prozess, Groesse, Stil
        EnumWindows(delegate (IntPtr w, IntPtr l) {
          if (!IsWindowVisible(w)) return true;
          string t = Title(w); uint pid; GetWindowThreadProcessId(w, out pid);
          RECT r; GetWindowRect(w, out r);
          int st = GetWindowLong(w, GWL_STYLE); bool owned = GetWindow(w, 4) != IntPtr.Zero;
          if (t.Length == 0 && (r.R - r.L) < 200) return true;
          Out("win " + Proc(pid) + "|" + (r.R - r.L) + "x" + (r.B - r.T) + "|" + ((st & WS_MAXIMIZEBOX) != 0 ? "max" : "-") + ((st & WS_THICKFRAME) != 0 ? "+rand" : "") + (owned ? "+besitzer" : "") + (w == pds ? "|PDS" : w == login ? "|ANMELDUNG" : "|") + "|" + Clean(t));
          return true;
        }, IntPtr.Zero);
        Out("listend"); break;
      case "scan":
        lastState = ""; Scan(); break;
      case "login":
        Scan();
        if (pds != IntPtr.Zero || login == IntPtr.Zero || a.Length < 3) { Out("login kein Anmeldefenster"); break; }
        try {
          string u = Encoding.UTF8.GetString(Convert.FromBase64String(a[1])), p = Encoding.UTF8.GetString(Convert.FromBase64String(a[2]));
          string res = TypeLogin(login, u, p); p = null;
          Out("login " + (res.Length == 0 ? "ok" : res));
        } catch (Exception ex) { Out("login Fehler: " + Clean(ex.Message)); }
        break;
      case "close":
        Out("closed " + ClosePds()); break;
      case "exit":
        Release(); quit = true; PostQuitMessage(0); break;
    }
  }

  static void Tick() {
    if (busy) return;
    busy = true;
    try {
      while (true) {
        string c = null;
        lock (lk) { if (q.Count > 0) c = q.Dequeue(); }
        if (c == null) break;
        try { Cmd(c); } catch (Exception ex) { Out("log Befehl " + c + ": " + Clean(ex.Message)); }
        if (quit) return;
      }
      if (++scanCount >= 8) { scanCount = 0; Scan(); }
      if (pds == IntPtr.Zero || app == IntPtr.Zero) return;
      if (!IsWindow(app)) { Release(); return; }
      if (IsIconic(app)) {
        if (!minByUs && !IsIconic(pds)) { ShowWindow(pds, 7); minByUs = true; }
        return;
      }
      if (minByUs) { minByUs = false; if (IsIconic(pds)) ShowWindow(pds, 4); Place(true); if (docked) Raise(); else Below(); }
      if (docked && IsIconic(pds)) { docked = false; Out("min"); }
      IntPtr fg = GetForegroundWindow();
      CycleTick();
      if (cycleAt != DateTime.MinValue) return;                       // pds ist gerade kurz maximiert - nicht dazwischenfunken
      if (IsZoomed(pds)) { ShowWindow(pds, 9); Place(true); }
      if (appMoving || !(fg == pds && (GetAsyncKeyState(0x01) & 0x8000) != 0)) Place(false);   // beim Verschieben der App immer mitziehen   // pds wird gerade gezogen: erst nach dem Loslassen zurueckholen
      if (fg != lastFg) {
        lastFg = fg;
        if (docked && fg == app) Raise();
        else if (!docked && fg == pds) Out("fg");
      }
      if (docked && !IsIconic(pds) && (fg == app || fg == pds) && !PdsAboveApp()) Raise();   // z. B. nach dem Verschieben der App
      if (!docked && fg == app && PdsAboveApp()) Below();                                   // anderer Tab offen: pds gehoert hinter die App
      if (DateTime.Now < settleUntil && ++settleTick % 8 == 0) {                         // in der Startphase alle ~0,5 s hart nachziehen
        if (IsIconic(pds) && docked) ShowWindow(pds, 9);
        if (settleTick == 40 && docked) MaxCycle(); else if (cycleAt == DateTime.MinValue) Place(true);   // ~2,5 s nach dem Login einmal kurz maximieren und zurueck
        if (docked && (fg == app || fg == pds)) Raise();
        if (settleTick % 32 == 0) { RECT q; GetWindowRect(pds, out q); Out("log Einpassen nach Login: " + q.L + "," + q.T + " " + (q.R - q.L) + "x" + (q.B - q.T) + (IsZoomed(pds) ? " maximiert" : "") + (docked ? " (pds-Tab)" : " (anderer Tab)")); }
      }
    } catch (Exception ex) { Out("log " + Clean(ex.Message)); }
    finally { busy = false; }
  }

  static void OnEvent(IntPtr hook, uint ev, IntPtr h, int obj, int child, uint thread, uint time) {
    if (ev == 0x800B && (h != app || obj != 0)) return;   // nur Bewegungen des App-Fensters
    if (h == app && ev == 0x000A) appMoving = true;       // Verschieben/Groesse aendern beginnt
    if (h == app && ev == 0x000B) appMoving = false;      // ... und endet
    Tick();
  }

  public static void Main(string[] args) {
    try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { try { SetProcessDPIAware(); } catch { } }
    mainTid = GetCurrentThreadId();
    Thread rd = new Thread(delegate () {
      try {
        string l;
        while ((l = Console.In.ReadLine()) != null) { lock (lk) q.Enqueue(l); PostThreadMessage(mainTid, WM_APP, IntPtr.Zero, IntPtr.Zero); }
      } catch { }
      lock (lk) q.Enqueue("exit");                       // App beendet: pds wieder freigeben
      PostThreadMessage(mainTid, WM_APP, IntPtr.Zero, IntPtr.Zero);
    });
    rd.IsBackground = true; rd.Start();
    hookFn = OnEvent;
    SetWinEventHook(0x0003, 0x0003, IntPtr.Zero, hookFn, 0, 0, 0);       // Vordergrund gewechselt
    SetWinEventHook(0x0016, 0x0017, IntPtr.Zero, hookFn, 0, 0, 0);       // minimiert / wiederhergestellt
    SetTimer(IntPtr.Zero, UIntPtr.Zero, 60, IntPtr.Zero);
    lastFg = GetForegroundWindow();
    Out("log bereit");
    Scan();
    MSG m;
    while (!quit && GetMessage(out m, IntPtr.Zero, 0, 0) > 0) {
      if (m.hwnd == IntPtr.Zero && (m.message == WM_APP || m.message == WM_TIMER)) { Tick(); continue; }
      TranslateMessage(ref m); DispatchMessage(ref m);
    }
    Out("released");
  }
}
