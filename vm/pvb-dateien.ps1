# PV-Board Dateifenster fuer die pds-VM  (C:\PDS-Start\pvb-dateien.ps1)
# Eigenes Dateifenster statt Explorer (der startet in der pds-Sitzung nicht). Wird vom PV-Board-Helfer geoeffnet.
# Das Fenster ist in C# geschrieben und wird beim ersten Start einmal uebersetzt (danach liegt es fertig unter
# %LOCALAPPDATA%\PV-Board\) - dadurch laeuft es fluessig. Bei einem Fehler erscheint eine Meldung mit dem Grund.
param([string]$Ordner = 'ablage', [string]$Markieren = '')
$ErrorActionPreference = 'Stop'
$CmdFile = Join-Path $env:TEMP 'pvb-dateien.cmd.txt'
$code = @'
using System;
using System.IO;
using System.Text;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using System.Collections.Generic;
using System.Collections.Specialized;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

public static class PvbNative {
  [DllImport("user32.dll")] public static extern bool ReleaseCapture();
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, string l);
  [DllImport("uxtheme.dll", CharSet = CharSet.Unicode)] public static extern int SetWindowTheme(IntPtr h, string app, string id);
  [DllImport("user32.dll")] public static extern bool ShowScrollBar(IntPtr h, int bar, bool show);
  public static void Drag(Form f, int hit) { ReleaseCapture(); SendMessage(f.Handle, 0xA1, (IntPtr)hit, IntPtr.Zero); }
}

public static class PvbT {
  public static readonly Color Head = Color.FromArgb(26, 44, 75);
  public static readonly Color Bg = Color.FromArgb(34, 38, 45);
  public static readonly Color Side = Color.FromArgb(31, 35, 41);
  public static readonly Color Surf = Color.FromArgb(45, 50, 58);
  public static readonly Color Surf2 = Color.FromArgb(53, 59, 68);
  public static readonly Color Field = Color.FromArgb(38, 42, 49);
  public static readonly Color Line = Color.FromArgb(65, 72, 82);
  public static readonly Color RowLine = Color.FromArgb(52, 58, 67);
  public static readonly Color HeadRow = Color.FromArgb(42, 47, 55);
  public static readonly Color Hover = Color.FromArgb(50, 56, 66);
  public static readonly Color Text = Color.FromArgb(238, 240, 243);
  public static readonly Color Mut = Color.FromArgb(174, 182, 192);
  public static readonly Color Mut2 = Color.FromArgb(123, 138, 155);
  public static readonly Color Acc = Color.FromArgb(250, 185, 15);
  public static readonly Color AccHover = Color.FromArgb(255, 204, 64);
  public static readonly Color Sun = Color.FromArgb(239, 189, 48);
  public static readonly Color Ink = Color.FromArgb(27, 27, 27);
  public static readonly Color Sel = Color.FromArgb(58, 46, 18);
  public static readonly Color Danger = Color.FromArgb(240, 138, 128);
  public static readonly Color Menu = Color.FromArgb(48, 53, 62);
  public static readonly Font F = new Font("Segoe UI", 9.75f);
  public static readonly Font FB = new Font("Segoe UI Semibold", 9.75f);
  public static readonly Font FS = new Font("Segoe UI", 8.5f);
  public static readonly Font FSB = new Font("Segoe UI Semibold", 8f);
  public static readonly Font FT = new Font("Segoe UI Semibold", 10.5f);
  public static readonly Font FBadge = new Font("Segoe UI", 6.75f, FontStyle.Bold);

  public static GraphicsPath Round(RectangleF r, float rad) {
    var p = new GraphicsPath(); float d = rad * 2;
    if (rad <= 0) { p.AddRectangle(r); return p; }
    p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
    p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
    p.CloseFigure(); return p;
  }
  public static void Fill(Graphics g, RectangleF r, float rad, Color fill, Color border) {
    using (var p = Round(r, rad)) {
      using (var b = new SolidBrush(fill)) g.FillPath(b, p);
      if (border != Color.Empty) using (var pen = new Pen(border)) g.DrawPath(pen, p);
    }
  }
  public static void Txt(Graphics g, string s, Font f, Rectangle r, Color c, TextFormatFlags extra) {
    TextRenderer.DrawText(g, s, f, r, c, TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix | TextFormatFlags.EndEllipsis | extra);
  }
}

// Strich-Symbole wie im Board (24er Raster)
public static class PvbIco {
  public static void Draw(Graphics g, string n, RectangleF r, Color c, float w) {
    g.SmoothingMode = SmoothingMode.AntiAlias;
    float s = Math.Min(r.Width, r.Height) / 24f;
    float ox = r.X + (r.Width - 24 * s) / 2, oy = r.Y + (r.Height - 24 * s) / 2;
    Func<float, float, PointF> P = (x, y) => new PointF(ox + x * s, oy + y * s);
    using (var p = new Pen(c, w))
    using (var b = new SolidBrush(c)) {
      p.StartCap = LineCap.Round; p.EndCap = LineCap.Round; p.LineJoin = LineJoin.Round;
      switch (n) {
        case "back": g.DrawLines(p, new[] { P(15, 18), P(9, 12), P(15, 6) }); break;
        case "fwd": g.DrawLines(p, new[] { P(9, 18), P(15, 12), P(9, 6) }); break;
        case "up": g.DrawLines(p, new[] { P(6, 15), P(12, 9), P(18, 15) }); break;
        case "search": g.DrawEllipse(p, ox + 4 * s, oy + 4 * s, 14 * s, 14 * s); g.DrawLine(p, P(20, 20), P(16.5f, 16.5f)); break;
        case "send": g.DrawLine(p, P(12, 20), P(12, 9)); g.DrawLines(p, new[] { P(7, 14), P(12, 9), P(17, 14) }); g.DrawLine(p, P(5, 4), P(19, 4)); break;
        case "down": g.DrawLine(p, P(12, 4), P(12, 15)); g.DrawLines(p, new[] { P(7, 10), P(12, 15), P(17, 10) }); g.DrawLine(p, P(5, 20), P(19, 20)); break;
        case "mac": g.DrawRectangle(p, ox + 3 * s, oy + 4 * s, 18 * s, 12 * s); g.DrawLine(p, P(8, 20), P(16, 20)); g.DrawLine(p, P(12, 16), P(12, 20)); break;
        case "doc": g.DrawLines(p, new[] { P(14, 3), P(5, 3), P(5, 21), P(19, 21), P(19, 8), P(14, 3) }); g.DrawLines(p, new[] { P(14, 3), P(14, 8), P(19, 8) }); break;
        case "desk": g.DrawRectangle(p, ox + 3 * s, oy + 4 * s, 18 * s, 13 * s); g.DrawLine(p, P(8, 21), P(16, 21)); break;
        case "folder": g.FillPolygon(b, new[] { P(2, 5), P(9, 5), P(11, 7.5f), P(22, 7.5f), P(22, 19.5f), P(2, 19.5f) }); break;
        case "newfolder":
          g.DrawLines(p, new[] { P(3, 6), P(9, 6), P(11, 8), P(21, 8), P(21, 19), P(3, 19), P(3, 6) });
          g.DrawLine(p, P(12, 11), P(12, 16)); g.DrawLine(p, P(9.5f, 13.5f), P(14.5f, 13.5f)); break;
        case "open": g.DrawLines(p, new[] { P(14, 4), P(20, 4), P(20, 10) }); g.DrawLine(p, P(20, 4), P(11, 13)); g.DrawLines(p, new[] { P(19, 14), P(19, 20), P(4, 20), P(4, 5), P(10, 5) }); break;
        case "copy": g.DrawRectangle(p, ox + 9 * s, oy + 9 * s, 11 * s, 11 * s); g.DrawLines(p, new[] { P(5, 15), P(4, 15), P(4, 4), P(15, 4), P(15, 5) }); break;
        case "paste": g.DrawRectangle(p, ox + 5 * s, oy + 5 * s, 14 * s, 16 * s); g.DrawRectangle(p, ox + 9 * s, oy + 3 * s, 6 * s, 4 * s); break;
        case "rename": g.DrawLines(p, new[] { P(4, 20), P(8, 20), P(19, 9), P(15, 5), P(4, 16), P(4, 20) }); break;
        case "trash": g.DrawLine(p, P(4, 7), P(20, 7)); g.DrawLines(p, new[] { P(9, 7), P(9, 4), P(15, 4), P(15, 7) }); g.DrawLines(p, new[] { P(6, 7), P(7, 20), P(17, 20), P(18, 7) }); break;
        case "refresh": g.DrawArc(p, ox + 4 * s, oy + 4 * s, 16 * s, 16 * s, -60, 290); g.DrawLines(p, new[] { P(20, 4), P(20, 9), P(15, 9) }); break;
        case "max": g.DrawRectangle(p, ox + 6 * s, oy + 6 * s, 12 * s, 12 * s); break;
        case "restore": g.DrawRectangle(p, ox + 5 * s, oy + 9 * s, 10 * s, 10 * s); g.DrawLines(p, new[] { P(9, 9), P(9, 5), P(19, 5), P(19, 15), P(15, 15) }); break;
        case "close": g.DrawLine(p, P(7, 7), P(17, 17)); g.DrawLine(p, P(17, 7), P(7, 17)); break;
        case "sun":
          g.DrawEllipse(p, ox + 7.5f * s, oy + 7.5f * s, 9 * s, 9 * s);
          for (int k = 0; k < 8; k++) { double a = k * Math.PI / 4; g.DrawLine(p, P(12 + 7.2f * (float)Math.Cos(a), 12 + 7.2f * (float)Math.Sin(a)), P(12 + 10f * (float)Math.Cos(a), 12 + 10f * (float)Math.Sin(a))); }
          break;
      }
    }
  }
}

public class PvbEntry {
  public string Name, Path, Ext; public bool Dir; public long Size; public DateTime Time;
}

// Knopf mit Symbol und/oder Text, selbst gezeichnet
public class PvbBtn : Control {
  public string Icon, Label; public bool Primary, Danger; bool hover;
  public PvbBtn(string icon, string label, bool primary) {
    Icon = icon; Label = label; Primary = primary;
    SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
    Cursor = Cursors.Hand; Height = 30; Font = PvbT.FB; TabStop = false;
    Width = label == null ? 30 : TextRenderer.MeasureText(label, Font).Width + (icon != null ? 42 : 26);
  }
  protected override void OnMouseEnter(EventArgs e) { hover = true; Invalidate(); base.OnMouseEnter(e); }
  protected override void OnMouseLeave(EventArgs e) { hover = false; Invalidate(); base.OnMouseLeave(e); }
  protected override void OnEnabledChanged(EventArgs e) { Invalidate(); base.OnEnabledChanged(e); }
  protected override void OnPaint(PaintEventArgs e) {
    var g = e.Graphics; g.Clear(Parent != null ? Parent.BackColor : PvbT.Bg); g.SmoothingMode = SmoothingMode.AntiAlias;
    bool h = hover && Enabled;
    Color bg = Primary ? (h ? PvbT.AccHover : PvbT.Acc) : (h ? PvbT.Surf2 : PvbT.Surf);
    Color bd = Primary ? bg : (h ? Color.FromArgb(90, 98, 112) : PvbT.Line);
    Color fg = !Enabled ? Color.FromArgb(88, 96, 108) : Primary ? PvbT.Ink : (h ? Color.White : (Label == null ? PvbT.Mut : PvbT.Text));
    PvbT.Fill(g, new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f), 8, bg, bd);
    if (Label == null) { PvbIco.Draw(g, Icon, new RectangleF(7, 7, 16, 16), fg, 2f); return; }
    int x = 13;
    if (Icon != null) { PvbIco.Draw(g, Icon, new RectangleF(11, 7, 16, 16), fg, 2f); x = 33; }
    PvbT.Txt(g, Label, Font, new Rectangle(x, 0, Width - x - 8, Height), fg, TextFormatFlags.Left);
  }
}

// Knopf im blauen Kopf
public class PvbHeadBtn : Control {
  public string Icon; public bool Close; bool hover;
  public PvbHeadBtn(string icon, bool close) {
    Icon = icon; Close = close; Width = 46; Dock = DockStyle.Right; TabStop = false; Cursor = Cursors.Hand;
    SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true);
  }
  protected override void OnMouseEnter(EventArgs e) { hover = true; Invalidate(); base.OnMouseEnter(e); }
  protected override void OnMouseLeave(EventArgs e) { hover = false; Invalidate(); base.OnMouseLeave(e); }
  protected override void OnPaint(PaintEventArgs e) {
    e.Graphics.Clear(hover ? (Close ? Color.FromArgb(196, 43, 28) : Color.FromArgb(51, 80, 111)) : PvbT.Head);
    PvbIco.Draw(e.Graphics, Icon, new RectangleF(15, (Height - 16) / 2f, 16, 16), hover ? Color.White : Color.FromArgb(200, 211, 226), 1.6f);
    PvbFiles.Corners(this, e.Graphics);
  }
}

// Pfad als anklickbare Stufen
public class PvbCrumb : Control {
  public event Action<string> Navigate;
  List<KeyValuePair<string, string>> segs = new List<KeyValuePair<string, string>>();
  List<Rectangle> rects = new List<Rectangle>(); int hot = -1;
  public PvbCrumb() { SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true); Height = 30; Cursor = Cursors.Hand; }
  public void SetPath(string path, string rootLabel, string rootPath) {
    segs.Clear();
    if (!string.IsNullOrEmpty(path)) {
      string p = path.TrimEnd('\\');
      if (rootPath != null && p.StartsWith(rootPath.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase)) {
        string root = rootPath.TrimEnd('\\'); segs.Add(new KeyValuePair<string, string>(rootLabel, root + "\\"));
        string rest = p.Substring(root.Length).Trim('\\'); string acc = root;
        if (rest.Length > 0) foreach (var part in rest.Split('\\')) { acc = acc + "\\" + part; segs.Add(new KeyValuePair<string, string>(part, acc)); }
      } else {
        var di = new DirectoryInfo(path); var stack = new List<DirectoryInfo>();
        while (di != null) { stack.Insert(0, di); di = di.Parent; }
        foreach (var d in stack) segs.Add(new KeyValuePair<string, string>(d.Parent == null ? d.FullName.TrimEnd('\\') : d.Name, d.FullName));
      }
    }
    Invalidate();
  }
  protected override void OnPaint(PaintEventArgs e) {
    var g = e.Graphics; g.Clear(Parent != null ? Parent.BackColor : PvbT.Bg); g.SmoothingMode = SmoothingMode.AntiAlias;
    PvbT.Fill(g, new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f), 8, PvbT.Field, PvbT.Line);
    rects.Clear();
    var widths = new List<int>(); int sep = 16, total = 0;
    for (int i = 0; i < segs.Count; i++) { int w = TextRenderer.MeasureText(segs[i].Key, i == segs.Count - 1 ? PvbT.FB : PvbT.F).Width + 10; widths.Add(w); total += w + (i > 0 ? sep : 0); }
    int start = 0, avail = Width - 16;
    while (total > avail && start < segs.Count - 1) { total -= widths[start] + sep; start++; }
    int x = 6;
    if (start > 0) { PvbT.Txt(g, "\u2026", PvbT.F, new Rectangle(x, 0, 16, Height), PvbT.Mut2, TextFormatFlags.Left); x += 16; }
    for (int i = 0; i < segs.Count; i++) {
      if (i < start) { rects.Add(Rectangle.Empty); continue; }
      if (i > start) { PvbT.Txt(g, "\u203a", PvbT.F, new Rectangle(x, 0, sep, Height), PvbT.Mut2, TextFormatFlags.HorizontalCenter); x += sep; }
      var r = new Rectangle(x, 5, Math.Min(widths[i], Width - x - 6), Height - 10); rects.Add(r);
      bool last = i == segs.Count - 1;
      if (i == hot && !last) PvbT.Fill(g, r, 6, PvbT.Surf2, Color.Empty);
      PvbT.Txt(g, segs[i].Key, last ? PvbT.FB : PvbT.F, new Rectangle(r.X + 5, 0, r.Width - 5, Height), last ? PvbT.Text : (i == hot ? Color.White : PvbT.Mut), TextFormatFlags.Left);
      x += widths[i];
    }
  }
  int Hit(Point p) { for (int i = 0; i < rects.Count; i++) if (rects[i].Contains(p)) return i; return -1; }
  protected override void OnMouseMove(MouseEventArgs e) { int h = Hit(e.Location); if (h != hot) { hot = h; Invalidate(); } base.OnMouseMove(e); }
  protected override void OnMouseLeave(EventArgs e) { hot = -1; Invalidate(); base.OnMouseLeave(e); }
  protected override void OnMouseClick(MouseEventArgs e) { int h = Hit(e.Location); if (h >= 0 && h < segs.Count - 1 && Navigate != null) Navigate(segs[h].Value); base.OnMouseClick(e); }
}

// Orte links
public class PvbPlaces : Control {
  public class Item { public string Key, Label, Hint, Icon, Section; }
  public List<Item> Items = new List<Item>();
  public string Active; public int DropIdx = -1; int hot = -1;
  List<Rectangle> rects = new List<Rectangle>();
  public event Action<string> Pick;
  public event Action<string, string[]> Dropped;
  public PvbPlaces() { SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true); AllowDrop = true; }
  protected override void OnPaint(PaintEventArgs e) {
    var g = e.Graphics; g.Clear(PvbT.Side); rects.Clear();
    int y = 10; string sec = null;
    foreach (var it in Items) {
      if (it.Section != sec) { sec = it.Section; PvbT.Txt(g, sec, PvbT.FSB, new Rectangle(18, y, Width - 24, 24), PvbT.Mut2, TextFormatFlags.Left); y += 26; }
      var r = new Rectangle(8, y, Width - 14, 34); rects.Add(r);
      int i = rects.Count - 1; bool on = it.Key == Active, drop = i == DropIdx;
      g.SmoothingMode = SmoothingMode.AntiAlias;
      if (drop) {
        PvbT.Fill(g, r, 8, PvbT.Sel, Color.Empty);
        using (var p = PvbT.Round(new RectangleF(r.X + 1, r.Y + 1, r.Width - 2, r.Height - 2), 7)) using (var pen = new Pen(PvbT.Acc, 1.5f)) { pen.DashStyle = DashStyle.Dash; g.DrawPath(pen, p); }
      } else if (on) PvbT.Fill(g, r, 8, PvbT.Surf2, Color.Empty);
      else if (i == hot) PvbT.Fill(g, r, 8, PvbT.Surf, Color.Empty);
      if (on) using (var b = new SolidBrush(PvbT.Acc)) g.FillRectangle(b, 0, r.Y + 8, 3, r.Height - 16);
      Color fg = on || drop ? PvbT.Acc : PvbT.Text;
      PvbIco.Draw(g, it.Icon, new RectangleF(r.X + 10, r.Y + 9, 16, 16), on || drop ? PvbT.Acc : PvbT.Mut, 1.9f);
      int hw = string.IsNullOrEmpty(it.Hint) ? 0 : TextRenderer.MeasureText(it.Hint, PvbT.FS).Width;
      PvbT.Txt(g, it.Label, on ? PvbT.FB : PvbT.F, new Rectangle(r.X + 34, r.Y, r.Width - 40 - hw, r.Height), fg, TextFormatFlags.Left);
      if (hw > 0) PvbT.Txt(g, it.Hint, PvbT.FS, new Rectangle(r.Right - hw - 8, r.Y, hw + 4, r.Height), PvbT.Mut2, TextFormatFlags.Left);
      y += 36;
    }
  }
  int Hit(Point p) { for (int i = 0; i < rects.Count; i++) if (rects[i].Contains(p)) return i; return -1; }
  protected override void OnMouseMove(MouseEventArgs e) { int h = Hit(e.Location); if (h != hot) { hot = h; Cursor = h >= 0 ? Cursors.Hand : Cursors.Default; Invalidate(); } base.OnMouseMove(e); }
  protected override void OnMouseLeave(EventArgs e) { hot = -1; Invalidate(); base.OnMouseLeave(e); }
  protected override void OnMouseClick(MouseEventArgs e) { int h = Hit(e.Location); if (h >= 0 && Pick != null) Pick(Items[h].Key); base.OnMouseClick(e); }
  protected override void OnDragOver(DragEventArgs e) {
    int h = Hit(PointToClient(new Point(e.X, e.Y)));
    bool files = e.Data.GetDataPresent(DataFormats.FileDrop);
    e.Effect = files && h >= 0 ? DragDropEffects.Copy : DragDropEffects.None;
    int d = files ? h : -1; if (d != DropIdx) { DropIdx = d; Invalidate(); }
    base.OnDragOver(e);
  }
  protected override void OnDragEnter(DragEventArgs e) { OnDragOver(e); base.OnDragEnter(e); }
  protected override void OnDragLeave(EventArgs e) { DropIdx = -1; Invalidate(); base.OnDragLeave(e); }
  protected override void OnDragDrop(DragEventArgs e) {
    int h = Hit(PointToClient(new Point(e.X, e.Y))); DropIdx = -1; Invalidate();
    var files = e.Data.GetData(DataFormats.FileDrop) as string[];
    if (h >= 0 && files != null && Dropped != null) Dropped(Items[h].Key, files);
    base.OnDragDrop(e);
  }
}

// Dateiliste: ListView, aber komplett selbst gezeichnet und doppelt gepuffert
public class PvbList : ListView {
  public int Hot = -1, DropRow = -1;
  public PvbList() {
    DoubleBuffered = true; OwnerDraw = true; View = View.Details; FullRowSelect = true; HideSelection = false; MultiSelect = true;
    HeaderStyle = ColumnHeaderStyle.Nonclickable; BorderStyle = BorderStyle.None; BackColor = PvbT.Surf; ForeColor = PvbT.Text;
    LabelEdit = true; AllowDrop = true; Font = PvbT.F;
    var il = new ImageList(); il.ImageSize = new Size(1, 38); SmallImageList = il;      // Zeilenhoehe 38 px
    Columns.Add("Name", 300); Columns.Add("Ge\u00e4ndert", 150); Columns.Add("Gr\u00f6\u00dfe", 90);
  }
  protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); try { PvbNative.SetWindowTheme(Handle, "DarkMode_Explorer", null); } catch { } }
  void Row(int i) { if (i >= 0 && i < Items.Count) Invalidate(Items[i].Bounds); }
  protected override void OnMouseMove(MouseEventArgs e) { var it = GetItemAt(e.X, e.Y); int h = it == null ? -1 : it.Index; if (h != Hot) { int o = Hot; Hot = h; Row(o); Row(h); } base.OnMouseMove(e); }
  protected override void OnMouseLeave(EventArgs e) { int o = Hot; Hot = -1; Row(o); base.OnMouseLeave(e); }
  public void SetDrop(int i) { if (i != DropRow) { int o = DropRow; DropRow = i; Row(o); Row(i); } }
  public void Fit() {
    if (Columns.Count < 3) return;
    int w = ClientSize.Width - Columns[1].Width - Columns[2].Width - 2;
    if (w > 120 && Columns[0].Width != w) Columns[0].Width = w;
    if (IsHandleCreated) PvbNative.ShowScrollBar(Handle, 0, false);       // nie einen waagerechten Balken
  }
  protected override void OnResize(EventArgs e) { base.OnResize(e); Fit(); if (IsHandleCreated) BeginInvoke((MethodInvoker)Fit); }
  protected override void OnLayout(LayoutEventArgs e) { base.OnLayout(e); Fit(); }
  protected override void OnDrawColumnHeader(DrawListViewColumnHeaderEventArgs e) {
    using (var b = new SolidBrush(PvbT.HeadRow)) e.Graphics.FillRectangle(b, e.Bounds);
    using (var p = new Pen(PvbT.Line)) e.Graphics.DrawLine(p, e.Bounds.Left, e.Bounds.Bottom - 1, e.Bounds.Right, e.Bounds.Bottom - 1);
    PvbT.Txt(e.Graphics, e.Header.Text, PvbT.FSB, new Rectangle(e.Bounds.X + (e.ColumnIndex == 0 ? 16 : 10), e.Bounds.Y, e.Bounds.Width - 12, e.Bounds.Height), PvbT.Mut2, TextFormatFlags.Left);
  }
  protected override void OnDrawItem(DrawListViewItemEventArgs e) { e.DrawDefault = false; }
  protected override void OnDrawSubItem(DrawListViewSubItemEventArgs e) {
    var g = e.Graphics; var r = e.Bounds; var en = e.Item.Tag as PvbEntry;
    bool sel = e.Item.Selected, drop = e.ItemIndex == DropRow, hot = e.ItemIndex == Hot;
    Color bg = sel || drop ? PvbT.Sel : hot ? PvbT.Hover : PvbT.Surf;
    using (var b = new SolidBrush(bg)) g.FillRectangle(b, r);
    using (var p = new Pen(PvbT.RowLine)) g.DrawLine(p, r.Left, r.Bottom - 1, r.Right, r.Bottom - 1);
    if (e.ColumnIndex == 0) {
      if (sel || drop) using (var b = new SolidBrush(PvbT.Acc)) g.FillRectangle(b, r.X, r.Y, 3, r.Height - 1);
      int x = r.X + 14, cy = r.Y + r.Height / 2;
      if (en != null && en.Dir) PvbIco.Draw(g, "folder", new RectangleF(x + 3, cy - 11, 22, 22), PvbT.Acc, 1);
      else if (en != null) {
        string lab; Color fg, bgc; PvbFiles.Badge(en.Ext, out lab, out fg, out bgc);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        PvbT.Fill(g, new RectangleF(x, cy - 10, 30, 20), 5, bgc, Color.Empty);
        TextRenderer.DrawText(g, lab, PvbT.FBadge, new Rectangle(x, cy - 10, 30, 20), fg, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix);
      }
      PvbT.Txt(g, e.Item.Text, sel ? PvbT.FB : PvbT.F, new Rectangle(x + 42, r.Y, r.Width - x - 46 + r.X, r.Height), sel ? PvbT.Acc : PvbT.Text, TextFormatFlags.Left);
    } else {
      PvbT.Txt(g, e.SubItem.Text, PvbT.F, new Rectangle(r.X + 10, r.Y, r.Width - 14, r.Height), PvbT.Mut, TextFormatFlags.Left);
    }
  }
}

// Eigenes Rechtsklick-Menue (ein normales Fenster - die Windows-Menues zeigen sich in der RemoteApp nur als leeres Kaestchen)
public class PvbMenu : Form {
  public class Item { public string Icon, Text, Keys; public bool Danger, Sep, Enabled = true; public Action Act; }
  List<Item> items = new List<Item>(); List<Rectangle> rects = new List<Rectangle>(); int hot = -1; bool done;
  public PvbMenu() {
    FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; TopMost = true; KeyPreview = true;
    BackColor = PvbT.Menu; Font = PvbT.F;
    SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true);
  }
  public void Add(string icon, string text, string keys, bool enabled, bool danger, Action act) { items.Add(new Item { Icon = icon, Text = text, Keys = keys, Enabled = enabled, Danger = danger, Act = act }); }
  public void Sep() { items.Add(new Item { Sep = true }); }
  public void ShowAt(Form owner, Point screen) {
    int h = 10; foreach (var it in items) h += it.Sep ? 11 : 32;
    Size = new Size(250, h);
    var wa = Screen.FromPoint(screen).WorkingArea;
    int x = Math.Min(screen.X, wa.Right - Width - 4), y = screen.Y; if (y + Height > wa.Bottom - 4) y = Math.Max(wa.Top, screen.Y - Height);
    Location = new Point(x, y);
    Region = new Region(PvbT.Round(new RectangleF(0, 0, Width, Height), 10));
    Show(owner); Activate();
  }
  protected override void OnPaint(PaintEventArgs e) {
    var g = e.Graphics; g.Clear(PvbT.Menu); g.SmoothingMode = SmoothingMode.AntiAlias;
    using (var p = PvbT.Round(new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f), 10)) using (var pen = new Pen(PvbT.Line)) g.DrawPath(pen, p);
    rects.Clear(); int y = 5;
    for (int i = 0; i < items.Count; i++) {
      var it = items[i];
      if (it.Sep) { rects.Add(Rectangle.Empty); using (var pen = new Pen(PvbT.Line)) g.DrawLine(pen, 10, y + 5, Width - 10, y + 5); y += 11; continue; }
      var r = new Rectangle(5, y, Width - 10, 32); rects.Add(r);
      if (i == hot && it.Enabled) PvbT.Fill(g, r, 7, PvbT.Surf2, Color.Empty);
      Color fg = !it.Enabled ? Color.FromArgb(100, 108, 120) : it.Danger ? PvbT.Danger : PvbT.Text;
      PvbIco.Draw(g, it.Icon, new RectangleF(r.X + 10, r.Y + 8, 16, 16), !it.Enabled ? fg : it.Danger ? PvbT.Danger : PvbT.Mut, 1.9f);
      PvbT.Txt(g, it.Text, PvbT.F, new Rectangle(r.X + 36, r.Y, r.Width - 110, r.Height), fg, TextFormatFlags.Left);
      if (!string.IsNullOrEmpty(it.Keys)) PvbT.Txt(g, it.Keys, PvbT.FS, new Rectangle(r.Right - 80, r.Y, 70, r.Height), PvbT.Mut2, TextFormatFlags.Right);
      y += 32;
    }
  }
  int Hit(Point p) { for (int i = 0; i < rects.Count; i++) if (rects[i].Contains(p) && !items[i].Sep) return i; return -1; }
  protected override void OnMouseMove(MouseEventArgs e) { int h = Hit(e.Location); if (h != hot) { hot = h; Cursor = h >= 0 && items[h].Enabled ? Cursors.Hand : Cursors.Default; Invalidate(); } base.OnMouseMove(e); }
  protected override void OnMouseLeave(EventArgs e) { hot = -1; Invalidate(); base.OnMouseLeave(e); }
  protected override void OnMouseUp(MouseEventArgs e) {
    int h = Hit(e.Location);
    if (h >= 0 && items[h].Enabled) { var a = items[h].Act; Finish(); if (a != null) a(); }
    base.OnMouseUp(e);
  }
  protected override void OnKeyDown(KeyEventArgs e) { if (e.KeyCode == Keys.Escape) Finish(); base.OnKeyDown(e); }
  protected override void OnDeactivate(EventArgs e) { base.OnDeactivate(e); Finish(); }
  void Finish() { if (done) return; done = true; BeginInvoke((MethodInvoker)delegate { Close(); }); }
}

public class PvbFiles : Form {
  string cmdFile, startPlace, startMark, cur, sig = "", pendingEdit;
  volatile string pollPath; volatile bool editing, polling;
  int loadTicket; bool dragOwn, noSearch;
  List<string> back = new List<string>(), fwd = new List<string>();
  string statusText, hint;
  DateTime statusUntil = DateTime.MinValue;
  Control head, bar, foot; PvbBtn bBack, bFwd, bUp, bNew, bSend; PvbHeadBtn bMax; PvbCrumb crumb; Panel searchHost; TextBox search;
  PvbPlaces places; PvbList lv; Splitter split;
  static string ViewFile { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PV-Board", "dateien-ansicht.txt"); } }
  System.Windows.Forms.Timer cmdTimer; System.Threading.Timer pollTimer;
  ToolTip tip = new ToolTip();

  public static void Run(string place, string mark, string cmdFile) {
    Application.EnableVisualStyles();
    Application.Run(new PvbFiles(place, mark, cmdFile));
  }

  // --- Orte ---
  public static string Ablage() { return Directory.Exists(@"B:\") ? @"B:\" : @"\\tsclient\Board"; }
  public static string PlacePath(string k) {
    switch (k) {
      case "ablage": return Ablage();
      case "mac": return Path.Combine(Ablage(), "Download");
      case "dokumente": return Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
      case "downloads": return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
      case "desktop": return Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
    }
    return null;
  }
  static string Norm(string p) { return string.IsNullOrEmpty(p) ? "" : p.TrimEnd('\\').ToLowerInvariant(); }
  static bool Same(string a, string b) { return Norm(a) == Norm(b); }
  static bool Under(string p, string root) { string a = Norm(p), r = Norm(root); return r.Length > 0 && (a == r || a.StartsWith(r + "\\")); }

  public static void Badge(string ext, out string label, out Color fg, out Color bg) {
    string e = (ext ?? "").TrimStart('.').ToLowerInvariant(); Color c;
    Color red = Color.FromArgb(229, 83, 75), blue = Color.FromArgb(106, 174, 251), green = Color.FromArgb(76, 195, 138), grey = Color.FromArgb(174, 182, 192), violet = Color.FromArgb(160, 130, 245);
    switch (e) {
      case "pdf": label = "PDF"; c = red; break;
      case "jpg": case "jpeg": label = "JPG"; c = blue; break;
      case "png": case "gif": case "bmp": case "tif": case "tiff": case "heic": case "webp": label = e.ToUpperInvariant(); c = blue; break;
      case "xls": case "xlsx": case "xlsm": case "csv": label = e.ToUpperInvariant(); c = green; break;
      case "doc": case "docx": case "rtf": case "odt": label = e.ToUpperInvariant(); c = blue; break;
      case "msg": case "eml": label = e.ToUpperInvariant(); c = violet; break;
      case "": label = "DATEI"; c = grey; break;
      default: label = e.ToUpperInvariant(); c = grey; break;
    }
    if (label.Length > 4) label = label.Substring(0, 4);
    if (label == "DATE") label = "\u2013";
    bg = Color.FromArgb(46, c);
    fg = Color.FromArgb(Math.Min(255, c.R + 25), Math.Min(255, c.G + 40), Math.Min(255, c.B + 30));
  }

  public PvbFiles(string place, string mark, string cmdFile) {
    this.cmdFile = cmdFile; startPlace = string.IsNullOrEmpty(place) ? "ablage" : place; startMark = mark;
    Text = "PV-Board Dateien"; FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.Manual; TopMost = true; KeyPreview = true;
    BackColor = PvbT.Line; Padding = new Padding(1); Font = PvbT.F; ForeColor = PvbT.Text; DoubleBuffered = true;
    var wa = Screen.PrimaryScreen.WorkingArea;
    Width = Math.Min(wa.Width - 40, Math.Max(820, (int)(wa.Width * 0.6))); Height = Math.Min(wa.Height - 40, Math.Max(500, (int)(wa.Height * 0.72)));
    Left = wa.X + (wa.Width - Width) / 2; Top = wa.Y + (wa.Height - Height) / 2;
    MinimumSize = new Size(680, 400);
    int sideW = 196;
    try {
      if (File.Exists(ViewFile)) foreach (var ln in File.ReadAllLines(ViewFile)) {
        var kv = ln.Split('='); int n; if (kv.Length != 2 || !int.TryParse(kv[1], out n)) continue;
        if (kv[0] == "side") sideW = Math.Max(150, Math.Min(420, n));
        if (kv[0] == "w") Width = Math.Max(680, Math.Min(wa.Width - 20, n));
        if (kv[0] == "h") Height = Math.Max(400, Math.Min(wa.Height - 20, n));
      }
      Left = wa.X + (wa.Width - Width) / 2; Top = wa.Y + (wa.Height - Height) / 2;
    } catch { }
    hint = "In pds ziehen  \u00b7  auf \u201eAn den Mac\u201c ziehen = landet in den Mac-Downloads"; statusText = hint;

    // Kopf
    var h = new DoubleBufferedPanel { Dock = DockStyle.Top, Height = 42, BackColor = PvbT.Head };
    h.Paint += (s, e) => {
      PvbIco.Draw(e.Graphics, "sun", new RectangleF(13, 11, 20, 20), PvbT.Sun, 1.9f);
      int w = TextRenderer.MeasureText("Dateien", PvbT.FT).Width;
      PvbT.Txt(e.Graphics, "Dateien", PvbT.FT, new Rectangle(40, 0, w + 4, 42), PvbT.Text, TextFormatFlags.Left);
      PvbT.Txt(e.Graphics, "\u00b7  " + PlaceName(), PvbT.F, new Rectangle(40 + w + 2, 0, 400, 42), Color.FromArgb(159, 176, 196), TextFormatFlags.Left);
      Corners(h, e.Graphics);
    };
    MouseEventHandler move = (s, e) => { if (e.Button != MouseButtons.Left) return; if (e.Clicks >= 2) ToggleMax(); else PvbNative.Drag(this, 2); };
    h.MouseDown += move;
    var bClose = new PvbHeadBtn("close", true); bClose.Click += (s, e) => Close();
    bMax = new PvbHeadBtn("max", false); bMax.Click += (s, e) => ToggleMax();
    h.Controls.Add(bMax); h.Controls.Add(bClose);
    head = h;

    // Werkzeugleiste
    var t = new DoubleBufferedPanel { Dock = DockStyle.Top, Height = 48, BackColor = PvbT.Bg };
    t.Paint += (s, e) => { using (var p = new Pen(PvbT.Line)) e.Graphics.DrawLine(p, 0, t.Height - 1, t.Width, t.Height - 1); };
    bBack = new PvbBtn("back", null, false); bFwd = new PvbBtn("fwd", null, false); bUp = new PvbBtn("up", null, false);
    tip.SetToolTip(bBack, "Zur\u00fcck (Alt+Links)"); tip.SetToolTip(bFwd, "Vor (Alt+Rechts)"); tip.SetToolTip(bUp, "Ordner h\u00f6her (R\u00fccktaste)");
    bBack.Click += (s, e) => GoBack(); bFwd.Click += (s, e) => GoFwd(); bUp.Click += (s, e) => GoUp();
    crumb = new PvbCrumb(); crumb.Navigate += p => Go(p, new string[0], true);
    searchHost = new DoubleBufferedPanel { Height = 30, Width = 180, BackColor = PvbT.Bg };
    searchHost.Paint += (s, e) => {
      e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
      PvbT.Fill(e.Graphics, new RectangleF(0.5f, 0.5f, searchHost.Width - 1.5f, 28.5f), 8, PvbT.Field, search != null && search.Focused ? Color.FromArgb(106, 174, 251) : PvbT.Line);
      PvbIco.Draw(e.Graphics, "search", new RectangleF(9, 8, 14, 14), PvbT.Mut2, 2f);
    };
    search = new TextBox { BorderStyle = BorderStyle.None, BackColor = PvbT.Field, ForeColor = PvbT.Text, Font = PvbT.F, Location = new Point(30, 7), Width = 140 };
    search.TextChanged += (s, e) => { if (!noSearch) LoadDir(cur, new string[0]); };
    search.GotFocus += (s, e) => searchHost.Invalidate(); search.LostFocus += (s, e) => searchHost.Invalidate();
    searchHost.Controls.Add(search);
    bNew = new PvbBtn("newfolder", "Neuer Ordner", false); bNew.Click += (s, e) => NewFolder();
    bSend = new PvbBtn("send", "An den Mac senden", true); bSend.Click += (s, e) => SendSel();
    tip.SetToolTip(bSend, "Markierte Dateien nach B:\\Download \u2013 sie landen auf dem Mac in Downloads");
    t.Controls.AddRange(new Control[] { bBack, bFwd, bUp, crumb, searchHost, bNew, bSend });
    t.Resize += (s, e) => LayoutBar();
    bar = t;

    // Fuss
    var f = new DoubleBufferedPanel { Dock = DockStyle.Bottom, Height = 30, BackColor = PvbT.Bg };
    f.Paint += (s, e) => {
      var g = e.Graphics; using (var p = new Pen(PvbT.Line)) g.DrawLine(p, 0, 0, f.Width, 0);
      string cnt = lv == null ? "" : lv.Items.Count + (lv.Items.Count == 1 ? " Element" : " Elemente") + (lv.SelectedItems.Count > 0 ? "  \u00b7  " + lv.SelectedItems.Count + " markiert" : "");
      int cw = TextRenderer.MeasureText(cnt, PvbT.FS).Width;
      PvbT.Txt(g, statusText, PvbT.FS, new Rectangle(12, 0, f.Width - cw - 50, f.Height), statusText == hint ? PvbT.Mut2 : PvbT.Mut, TextFormatFlags.Left);
      PvbT.Txt(g, cnt, PvbT.FS, new Rectangle(f.Width - cw - 28, 0, cw + 4, f.Height), PvbT.Mut2, TextFormatFlags.Left);
      using (var b = new SolidBrush(PvbT.Line)) { int x = f.Width - 8, y = f.Height - 7; for (int i = 0; i < 3; i++) for (int j = 0; j <= i; j++) g.FillRectangle(b, x - j * 4 - 2, y - (i - j) * 4 - 2, 2, 2); }
      Corners(f, g);
    };
    f.MouseMove += (s, e) => { f.Cursor = e.X > f.Width - 18 ? Cursors.SizeNWSE : Cursors.Default; };
    f.MouseDown += (s, e) => { if (e.Button == MouseButtons.Left && e.X > f.Width - 18 && WindowState == FormWindowState.Normal) PvbNative.Drag(this, 17); };
    foot = f;

    // Orte
    places = new PvbPlaces { Dock = DockStyle.Left, Width = sideW };
    split = new Splitter { Dock = DockStyle.Left, Width = 6, BackColor = PvbT.Side, MinSize = 150, MinExtra = 360, Cursor = Cursors.VSplit };
    split.Paint += (s, e) => { using (var p = new Pen(PvbT.Line)) e.Graphics.DrawLine(p, split.Width - 1, 0, split.Width - 1, split.Height); };
    split.SplitterMoved += (s, e) => { places.Invalidate(); lv.Fit(); };
    places.Items.Add(new PvbPlaces.Item { Key = "ablage", Label = "Vom Mac", Hint = "B:", Icon = "down", Section = "AUSTAUSCH" });
    places.Items.Add(new PvbPlaces.Item { Key = "mac", Label = "An den Mac", Hint = "\u2192 Downloads", Icon = "mac", Section = "AUSTAUSCH" });
    places.Items.Add(new PvbPlaces.Item { Key = "dokumente", Label = "Dokumente", Icon = "doc", Section = "VM" });
    places.Items.Add(new PvbPlaces.Item { Key = "downloads", Label = "Downloads", Icon = "down", Section = "VM" });
    places.Items.Add(new PvbPlaces.Item { Key = "desktop", Label = "Desktop", Icon = "desk", Section = "VM" });
    places.Pick += k => Go(PlacePath(k), new string[0], true);
    places.Dropped += (k, files) => CopyInto(files, PlacePath(k), k == "mac");

    // Liste
    lv = new PvbList { Dock = DockStyle.Fill };
    lv.DoubleClick += (s, e) => OpenSel();
    lv.SelectedIndexChanged += (s, e) => foot.Invalidate();
    lv.MouseUp += (s, e) => { if (e.Button == MouseButtons.Right) ShowMenu(e.Location); };
    lv.BeforeLabelEdit += (s, e) => { editing = true; };
    lv.AfterLabelEdit += OnRenamed;
    lv.ItemDrag += OnItemDrag;
    lv.DragEnter += OnListDragOver; lv.DragOver += OnListDragOver;
    lv.DragLeave += (s, e) => lv.SetDrop(-1);
    lv.DragDrop += OnListDrop;

    Controls.Add(lv); Controls.Add(split); Controls.Add(places); Controls.Add(bar); Controls.Add(head); Controls.Add(foot);

    cmdTimer = new System.Windows.Forms.Timer { Interval = 400 };
    cmdTimer.Tick += (s, e) => CheckCmd();
    cmdTimer.Start();
    pollTimer = new System.Threading.Timer(Poll, null, 2000, 1500);
  }

  class DoubleBufferedPanel : Panel { public DoubleBufferedPanel() { DoubleBuffered = true; ResizeRedraw = true; } }

  protected override void OnShown(EventArgs e) {
    base.OnShown(e);
    PvbNative.SendMessage(search.Handle, 0x1501, (IntPtr)1, "Suchen");
    LayoutBar();
    Go(PlacePath(startPlace), string.IsNullOrEmpty(startMark) ? new string[0] : new[] { startMark }, false);
    Activate();
  }
  protected override void OnFormClosed(FormClosedEventArgs e) {
    try { pollTimer.Dispose(); } catch { }
    try {
      Directory.CreateDirectory(Path.GetDirectoryName(ViewFile));
      var b = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
      File.WriteAllLines(ViewFile, new[] { "side=" + places.Width, "w=" + b.Width, "h=" + b.Height });
    } catch { }
    base.OnFormClosed(e);
  }
  // Runde Ecken (nicht im Vollbild). Windows 10 kann Fensterecken nur hart abschneiden; damit die Kante weich wirkt,
  // zeichnen die Teile an den Ecken (Kopf, Schliessen-Knopf, Fusszeile) zusaetzlich eine geglaettete Randlinie.
  const int Radius = 10;
  public static void Corners(Control c, Graphics g) {
    var f = c.FindForm() as PvbFiles; if (f == null || f.WindowState == FormWindowState.Maximized) return;
    var pt = f.PointToClient(c.PointToScreen(Point.Empty));
    var st = g.Save();
    g.TranslateTransform(-pt.X, -pt.Y); g.SmoothingMode = SmoothingMode.AntiAlias;
    using (var p = PvbT.Round(new RectangleF(0.5f, 0.5f, f.Width - 1f, f.Height - 1f), Radius))
    using (var pen = new Pen(Color.FromArgb(100, 108, 122), 1.4f)) g.DrawPath(pen, p);
    g.Restore(st);
  }
  void UpdateShape() {
    if (WindowState == FormWindowState.Maximized) { Region = null; Padding = new Padding(0); return; }
    Padding = new Padding(1);
    using (var p = PvbT.Round(new RectangleF(0, 0, Width, Height), Radius + 0.5f)) Region = new Region(p);
    Invalidate();
  }
  protected override void OnResize(EventArgs e) { base.OnResize(e); UpdateShape(); if (head != null) { head.Invalidate(true); foot.Invalidate(); } }
  protected override void OnPaint(PaintEventArgs e) {
    base.OnPaint(e);
    if (WindowState == FormWindowState.Maximized) return;
    e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
    using (var p = PvbT.Round(new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f), Radius)) using (var pen = new Pen(Color.FromArgb(90, 98, 112))) e.Graphics.DrawPath(pen, p);
  }

  void LayoutBar() {
    int y = 9, x = 10;
    bBack.Location = new Point(x, y); bFwd.Location = new Point(x + 36, y); bUp.Location = new Point(x + 72, y);
    int r = bar.Width - 10;
    bSend.Location = new Point(r - bSend.Width, y); r = bSend.Left - 8;
    bNew.Location = new Point(r - bNew.Width, y); r = bNew.Left - 8;
    searchHost.Location = new Point(r - searchHost.Width, y); r = searchHost.Left - 8;
    crumb.Location = new Point(x + 110, y); crumb.Size = new Size(Math.Max(60, r - crumb.Left), 30);
  }
  void ToggleMax() {
    if (WindowState == FormWindowState.Maximized) { WindowState = FormWindowState.Normal; bMax.Icon = "max"; }
    else { MaximizedBounds = Screen.FromControl(this).WorkingArea; WindowState = FormWindowState.Maximized; bMax.Icon = "restore"; }
    bMax.Invalidate();
  }

  string PlaceKey(string path) {
    foreach (var k in new[] { "mac", "ablage", "dokumente", "downloads", "desktop" }) if (Same(path, PlacePath(k))) return k;
    return null;
  }
  string PlaceName() {
    if (cur == null) return "";
    if (Under(cur, PlacePath("mac"))) return "An den Mac";
    if (Under(cur, Ablage())) return "Vom Mac";
    var k = PlaceKey(cur); if (k == "dokumente") return "Dokumente"; if (k == "downloads") return "Downloads"; if (k == "desktop") return "Desktop";
    return new DirectoryInfo(cur).Name;
  }

  void Say(string s) { statusText = s; statusUntil = DateTime.Now.AddSeconds(8); foot.Invalidate(); }
  void UI(MethodInvoker m) { try { if (!IsDisposed && IsHandleCreated) BeginInvoke(m); } catch { } }

  // --- Laden ---
  class Result { public List<PvbEntry> List; public string Sig, Full, Err; }
  static Result Scan(string path, string q) {
    var res = new Result(); var all = new List<PvbEntry>(); var sb = new StringBuilder();
    try {
      var di = new DirectoryInfo(path); res.Full = di.FullName;
      foreach (var fi in di.GetFileSystemInfos()) {
        if ((fi.Attributes & FileAttributes.Hidden) != 0 || (fi.Attributes & FileAttributes.System) != 0) continue;
        var en = new PvbEntry { Name = fi.Name, Path = fi.FullName, Time = fi.LastWriteTime, Dir = (fi.Attributes & FileAttributes.Directory) != 0 };
        if (!en.Dir) { en.Ext = fi.Extension; en.Size = ((FileInfo)fi).Length; }
        all.Add(en); sb.Append(en.Name).Append(':').Append(en.Size).Append('/').Append(en.Time.Ticks).Append('|');
      }
    } catch (Exception ex) { res.Err = ex.Message; return res; }
    res.Sig = sb.ToString();
    var dirs = new List<PvbEntry>(); var files = new List<PvbEntry>();
    foreach (var en in all) {
      if (!string.IsNullOrEmpty(q) && en.Name.IndexOf(q, StringComparison.OrdinalIgnoreCase) < 0) continue;
      if (en.Dir) dirs.Add(en); else files.Add(en);
    }
    dirs.Sort((a, b) => string.Compare(a.Name, b.Name, StringComparison.CurrentCultureIgnoreCase));
    files.Sort((a, b) => b.Time.CompareTo(a.Time));
    dirs.AddRange(files); res.List = dirs; return res;
  }
  string[] SelectedNames() { var l = new List<string>(); foreach (ListViewItem it in lv.SelectedItems) l.Add(it.Text); return l.ToArray(); }
  string[] SelectedPaths() { var l = new List<string>(); foreach (ListViewItem it in lv.SelectedItems) l.Add(((PvbEntry)it.Tag).Path); return l.ToArray(); }

  void Go(string path, string[] sel, bool push) {
    if (string.IsNullOrEmpty(path)) return;
    if (Same(path, PlacePath("mac")) && Directory.Exists(Ablage()) && !Directory.Exists(path)) { try { Directory.CreateDirectory(path); } catch { } }
    if (push && cur != null && !Same(path, cur)) { back.Add(cur); fwd.Clear(); }
    if (search.Text.Length > 0) { noSearch = true; search.Text = ""; noSearch = false; }
    LoadDir(path, sel);
  }
  void LoadDir(string path, string[] sel) {
    if (string.IsNullOrEmpty(path)) return;
    if (sel == null) sel = SelectedNames();
    int ticket = ++loadTicket; string q = search.Text.Trim();
    ThreadPool.QueueUserWorkItem(delegate {
      var res = Scan(path, q);
      UI(delegate { if (ticket == loadTicket) ShowList(path, res, sel); });
    });
  }
  void ShowList(string path, Result res, string[] sel) {
    if (res.Err != null || res.List == null) {
      cur = path; lv.Items.Clear(); Say("Ordner nicht erreichbar \u2013 ist die Board-Ablage verbunden?"); Refresh2(); return;
    }
    cur = res.Full; sig = res.Sig; pollPath = cur;
    var want = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase); foreach (var x in sel ?? new string[0]) want[x] = true;
    lv.BeginUpdate(); lv.Items.Clear();
    var items = new ListViewItem[res.List.Count];
    for (int i = 0; i < res.List.Count; i++) {
      var en = res.List[i];
      var it = new ListViewItem(en.Name) { Tag = en };
      it.SubItems.Add(en.Time.ToString("dd.MM.yyyy  \u00b7  HH:mm"));
      it.SubItems.Add(en.Dir ? "" : Human(en.Size));
      if (want.ContainsKey(en.Name)) it.Selected = true;
      items[i] = it;
    }
    lv.Items.AddRange(items);
    lv.EndUpdate(); lv.Fit();
    if (lv.SelectedItems.Count > 0) { lv.SelectedItems[0].EnsureVisible(); lv.FocusedItem = lv.SelectedItems[0]; }
    if (pendingEdit != null) { var n = pendingEdit; pendingEdit = null; foreach (ListViewItem it in lv.Items) if (it.Text == n) { it.Selected = true; it.BeginEdit(); break; } }
    Refresh2();
  }
  void Refresh2() {
    var key = cur == null ? null : (Under(cur, PlacePath("mac")) ? "mac" : Under(cur, Ablage()) ? "ablage" : PlaceKey(cur));
    if (key == null && cur != null) foreach (var k in new[] { "dokumente", "downloads", "desktop" }) if (Under(cur, PlacePath(k))) { key = k; break; }
    places.Active = key; places.Invalidate();
    string root = Under(cur, Ablage()) ? Ablage() : null;
    crumb.SetPath(cur, "B:", root);
    bBack.Enabled = back.Count > 0; bFwd.Enabled = fwd.Count > 0;
    bUp.Enabled = cur != null && new DirectoryInfo(cur).Parent != null;
    bSend.Visible = !Under(cur, PlacePath("mac"));
    head.Invalidate(); foot.Invalidate();
  }
  static string Human(long n) {
    if (n < 1024) return n + " B";
    if (n < 1048576) return (n / 1024.0).ToString("N0") + " KB";
    if (n < 1073741824) return (n / 1048576.0).ToString("N1") + " MB";
    return (n / 1073741824.0).ToString("N1") + " GB";
  }
  void Reload() { LoadDir(cur, null); }

  // Ordner im Hintergrund beobachten (B: liefert keine Aenderungsmeldungen)
  void Poll(object o) {
    if (polling || editing) return; var p = pollPath; if (p == null) return;
    polling = true;
    try { var res = Scan(p, null); if (res.Err == null && res.Sig != sig && p == pollPath) UI(delegate { if (!editing) Reload(); }); }
    finally { polling = false; }
  }

  void CheckCmd() {
    if (statusText != hint && DateTime.Now > statusUntil) { statusText = hint; foot.Invalidate(); }
    try {
      if (!File.Exists(cmdFile)) return;
      string c = File.ReadAllText(cmdFile, Encoding.UTF8).Trim().TrimStart('\uFEFF'); File.Delete(cmdFile);
      if (c == "close") { Close(); return; }
      var p = c.Split('|');
      if (p[0] == "open" && p.Length > 1) {
        Go(PlacePath(p[1]), p.Length > 2 && p[2].Length > 0 ? new[] { p[2] } : new string[0], true);
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        TopMost = false; TopMost = true; Activate();
      }
    } catch { }
  }

  // --- Navigation ---
  void GoBack() { if (back.Count == 0) return; var p = back[back.Count - 1]; back.RemoveAt(back.Count - 1); fwd.Add(cur); Go(p, new string[0], false); }
  void GoFwd() { if (fwd.Count == 0) return; var p = fwd[fwd.Count - 1]; fwd.RemoveAt(fwd.Count - 1); back.Add(cur); Go(p, new string[0], false); }
  void GoUp() { if (cur == null) return; var d = new DirectoryInfo(cur); if (d.Parent != null) Go(d.Parent.FullName, new[] { d.Name }, true); }

  // --- Aktionen ---
  void OpenSel() {
    if (lv.SelectedItems.Count == 0) return; var en = (PvbEntry)lv.SelectedItems[0].Tag;
    if (en.Dir) Go(en.Path, new string[0], true);
    else try { Process.Start(en.Path); } catch (Exception ex) { Say("\u00d6ffnen ging nicht: " + ex.Message); }
  }
  static string Names(List<string> n) { return n.Count == 1 ? "\u201e" + n[0] + "\u201c" : n.Count + " Elemente"; }
  static void CopyAny(string src, string dstDir) {
    string name = Path.GetFileName(src.TrimEnd('\\'));
    if (Directory.Exists(src)) CopyDir(src, Path.Combine(dstDir, name)); else File.Copy(src, Path.Combine(dstDir, name), true);
  }
  static void CopyDir(string s, string d) {
    Directory.CreateDirectory(d);
    foreach (var f in Directory.GetFiles(s)) File.Copy(f, Path.Combine(d, Path.GetFileName(f)), true);
    foreach (var x in Directory.GetDirectories(s)) CopyDir(x, Path.Combine(d, Path.GetFileName(x)));
  }
  void CopyInto(string[] files, string dst, bool toMac) {
    if (files == null || files.Length == 0 || string.IsNullOrEmpty(dst)) return;
    if (toMac && !Directory.Exists(dst) && Directory.Exists(Ablage())) { try { Directory.CreateDirectory(dst); } catch { } }
    if (!Directory.Exists(dst)) { Say("Ziel nicht erreichbar \u2013 ist die Board-Ablage verbunden?"); return; }
    var todo = new List<string>(); foreach (var f in files) if (!Same(Path.GetDirectoryName(f.TrimEnd('\\')), dst)) todo.Add(f);
    if (todo.Count == 0) return;
    bool mac = toMac || Same(dst, PlacePath("mac"));
    Say((todo.Count == 1 ? "\u201e" + Path.GetFileName(todo[0].TrimEnd('\\')) + "\u201c wird" : todo.Count + " Elemente werden") + (mac ? " an den Mac gesendet \u2026" : " kopiert \u2026"));
    ThreadPool.QueueUserWorkItem(delegate {
      string err = null; var done = new List<string>();
      foreach (var f in todo) { try { CopyAny(f, dst); done.Add(Path.GetFileName(f.TrimEnd('\\'))); } catch (Exception ex) { err = ex.Message; } }
      UI(delegate {
        if (err != null) Say("Kopieren ging nicht: " + err);
        else if (mac) Say(Names(done) + " an den Mac gesendet \u2013 landet dort in Downloads");
        else Say(Names(done) + " kopiert nach " + new DirectoryInfo(dst).Name);
        if (Same(dst, cur)) LoadDir(cur, done.ToArray());
      });
    });
  }
  void MoveInto(string[] files, string dst) {
    var todo = new List<string>(); foreach (var f in files) if (!Same(Path.GetDirectoryName(f.TrimEnd('\\')), dst) && !Same(f, dst)) todo.Add(f);
    if (todo.Count == 0) return;
    ThreadPool.QueueUserWorkItem(delegate {
      string err = null; var done = new List<string>();
      foreach (var f in todo) {
        string name = Path.GetFileName(f.TrimEnd('\\')), to = Path.Combine(dst, name);
        try { if (Directory.Exists(f)) Directory.Move(f, to); else { if (File.Exists(to)) File.Delete(to); File.Move(f, to); } done.Add(name); } catch (Exception ex) { err = ex.Message; }
      }
      UI(delegate { Say(err != null ? "Verschieben ging nicht: " + err : Names(done) + " verschoben nach " + new DirectoryInfo(dst).Name); Reload(); });
    });
  }
  void SendSel() { var l = SelectedPaths(); if (l.Length == 0) { Say("Erst eine oder mehrere Dateien markieren."); return; } CopyInto(l, PlacePath("mac"), true); }
  void CopySel() { var l = SelectedPaths(); if (l.Length == 0) return; var c = new StringCollection(); c.AddRange(l); try { Clipboard.SetFileDropList(c); Say(l.Length + " kopiert \u2013 mit Strg+V einf\u00fcgen"); } catch { } }
  void Paste() { try { if (Clipboard.ContainsFileDropList()) { var c = Clipboard.GetFileDropList(); var a = new string[c.Count]; c.CopyTo(a, 0); CopyInto(a, cur, false); } } catch { } }
  void RenameSel() { if (lv.SelectedItems.Count == 1) lv.SelectedItems[0].BeginEdit(); }
  void DeleteSel() {
    var l = SelectedPaths(); if (l.Length == 0) return;
    bool net = Under(cur, Ablage()) || (cur ?? "").StartsWith(@"\\");
    var n = new List<string>(); foreach (var p in l) n.Add(Path.GetFileName(p.TrimEnd('\\')));
    string msg = Names(n) + (net ? " endg\u00fcltig l\u00f6schen?\n\nIn der Board-Ablage gibt es keinen Papierkorb." : " in den Papierkorb der VM legen?");
    if (MessageBox.Show(this, msg, "L\u00f6schen", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
    string err = null;
    foreach (var p in l) {
      try {
        if (Directory.Exists(p)) { if (net) Directory.Delete(p, true); else Microsoft.VisualBasic.FileIO.FileSystem.DeleteDirectory(p, Microsoft.VisualBasic.FileIO.UIOption.OnlyErrorDialogs, Microsoft.VisualBasic.FileIO.RecycleOption.SendToRecycleBin); }
        else { if (net) File.Delete(p); else Microsoft.VisualBasic.FileIO.FileSystem.DeleteFile(p, Microsoft.VisualBasic.FileIO.UIOption.OnlyErrorDialogs, Microsoft.VisualBasic.FileIO.RecycleOption.SendToRecycleBin); }
      } catch (Exception ex) { err = ex.Message; }
    }
    Say(err != null ? "L\u00f6schen ging nicht ganz: " + err : Names(n) + " gel\u00f6scht"); LoadDir(cur, new string[0]);
  }
  void NewFolder() {
    if (cur == null) return;
    string n = "Neuer Ordner"; int i = 1;
    while (Directory.Exists(Path.Combine(cur, n)) || File.Exists(Path.Combine(cur, n))) { i++; n = "Neuer Ordner (" + i + ")"; }
    try { Directory.CreateDirectory(Path.Combine(cur, n)); pendingEdit = n; LoadDir(cur, new[] { n }); } catch (Exception ex) { Say("Ordner anlegen ging nicht: " + ex.Message); }
  }
  void OnRenamed(object s, LabelEditEventArgs e) {
    editing = false;
    if (e.Label == null) return;
    var it = lv.Items[e.Item]; var en = (PvbEntry)it.Tag; string nn = e.Label.Trim();
    if (nn.Length == 0 || nn == en.Name) { e.CancelEdit = true; return; }
    if (nn.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0) { e.CancelEdit = true; Say("Dieser Name enth\u00e4lt unzul\u00e4ssige Zeichen."); return; }
    string to = Path.Combine(cur, nn);
    try { if (en.Dir) Directory.Move(en.Path, to); else File.Move(en.Path, to); en.Name = nn; en.Path = to; en.Ext = Path.GetExtension(nn); Say("Umbenannt in \u201e" + nn + "\u201c"); }
    catch (Exception ex) { e.CancelEdit = true; Say("Umbenennen ging nicht: " + ex.Message); }
  }

  void ShowMenu(Point at) {
    var hit = lv.GetItemAt(at.X, at.Y);
    if (hit != null && !hit.Selected) { lv.SelectedItems.Clear(); hit.Selected = true; }
    int n = lv.SelectedItems.Count; bool inMac = Under(cur, PlacePath("mac")); bool canPaste = false;
    try { canPaste = Clipboard.ContainsFileDropList(); } catch { }
    var m = new PvbMenu();
    if (n > 0) {
      m.Add("open", "\u00d6ffnen", "Enter", n == 1, false, OpenSel);
      if (!inMac) m.Add("send", "An den Mac senden", "", true, false, SendSel);
      m.Sep();
      m.Add("copy", "Kopieren", "Strg+C", true, false, CopySel);
      m.Add("paste", "Einf\u00fcgen", "Strg+V", canPaste, false, Paste);
      m.Add("rename", "Umbenennen", "F2", n == 1, false, RenameSel);
      m.Sep();
      m.Add("trash", "L\u00f6schen", "Entf", true, true, DeleteSel);
    } else {
      m.Add("newfolder", "Neuer Ordner", "", true, false, NewFolder);
      m.Add("paste", "Einf\u00fcgen", "Strg+V", canPaste, false, Paste);
      m.Sep();
      m.Add("refresh", "Aktualisieren", "F5", true, false, Reload);
    }
    m.ShowAt(this, lv.PointToScreen(at));
  }

  // --- Ziehen ---
  void OnItemDrag(object s, ItemDragEventArgs e) {
    var l = SelectedPaths(); if (l.Length == 0) return;
    var c = new StringCollection(); c.AddRange(l);
    var d = new DataObject(); d.SetFileDropList(c);
    dragOwn = true;
    try { lv.DoDragDrop(d, DragDropEffects.Copy | DragDropEffects.Move); } finally { dragOwn = false; lv.SetDrop(-1); }
  }
  void OnListDragOver(object s, DragEventArgs e) {
    if (!e.Data.GetDataPresent(DataFormats.FileDrop)) { e.Effect = DragDropEffects.None; return; }
    var pt = lv.PointToClient(new Point(e.X, e.Y)); var it = lv.GetItemAt(pt.X, pt.Y);
    int drop = -1;
    if (it != null && ((PvbEntry)it.Tag).Dir && !(dragOwn && it.Selected)) drop = it.Index;
    lv.SetDrop(drop);
    if (dragOwn && drop < 0) { e.Effect = DragDropEffects.None; return; }
    e.Effect = dragOwn ? DragDropEffects.Move : DragDropEffects.Copy;
  }
  void OnListDrop(object s, DragEventArgs e) {
    var files = e.Data.GetData(DataFormats.FileDrop) as string[]; int drop = lv.DropRow; lv.SetDrop(-1);
    if (files == null || files.Length == 0) return;
    string dst = drop >= 0 && drop < lv.Items.Count ? ((PvbEntry)lv.Items[drop].Tag).Path : cur;
    if (dragOwn) MoveInto(files, dst); else CopyInto(files, dst, false);
  }

  // --- Tasten ---
  protected override bool ProcessCmdKey(ref Message msg, Keys k) {
    if (editing) return base.ProcessCmdKey(ref msg, k);
    if (k == (Keys.Control | Keys.F)) { search.Focus(); search.SelectAll(); return true; }
    if (k == Keys.F5) { Reload(); return true; }
    if (search.Focused) {
      if (k == Keys.Escape) { search.Text = ""; lv.Focus(); return true; }
      if (k == Keys.Down || k == Keys.Enter) { lv.Focus(); if (lv.Items.Count > 0 && lv.SelectedItems.Count == 0) lv.Items[0].Selected = true; return true; }
      return base.ProcessCmdKey(ref msg, k);
    }
    switch (k) {
      case Keys.Delete: DeleteSel(); return true;
      case Keys.F2: RenameSel(); return true;
      case Keys.Enter: OpenSel(); return true;
      case Keys.Back: GoUp(); return true;
      case Keys.Alt | Keys.Left: GoBack(); return true;
      case Keys.Alt | Keys.Right: GoFwd(); return true;
      case Keys.Control | Keys.C: CopySel(); return true;
      case Keys.Control | Keys.V: Paste(); return true;
      case Keys.Control | Keys.A: lv.BeginUpdate(); foreach (ListViewItem it in lv.Items) it.Selected = true; lv.EndUpdate(); return true;
      case Keys.Escape: if (search.Text.Length > 0) { search.Text = ""; return true; } break;
    }
    return base.ProcessCmdKey(ref msg, k);
  }
}
'@
try {
  $dir = Join-Path $env:LOCALAPPDATA 'PV-Board'
  if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
  $sha = [Security.Cryptography.SHA1]::Create()
  $hash = ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($code)))).Replace('-', '').Substring(0, 12)
  $dll = Join-Path $dir ('pvb-dateien-' + $hash + '.dll')
  if (-not (Test-Path -LiteralPath $dll)) {
    Remove-Item -LiteralPath (Join-Path $env:TEMP 'pvb-dateien-fehler.txt') -ErrorAction SilentlyContinue
    Get-ChildItem -LiteralPath $dir -Filter 'pvb-dateien-*.dll' -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
    Add-Type -TypeDefinition $code -ReferencedAssemblies System.Windows.Forms, System.Drawing, Microsoft.VisualBasic -OutputAssembly $dll -OutputType Library -IgnoreWarnings
  }
  if (-not ('PvbFiles' -as [type])) { Add-Type -Path $dll }
  [PvbFiles]::Run($Ordner, $Markieren, $CmdFile)
} catch {
  $msg = $_.Exception.Message
  ($msg + "`r`n`r`n" + ($_ | Out-String)) | Set-Content -LiteralPath (Join-Path $env:TEMP 'pvb-dateien-fehler.txt') -ErrorAction SilentlyContinue
  Add-Type -AssemblyName System.Windows.Forms
  [void][System.Windows.Forms.MessageBox]::Show(('Das Dateifenster konnte nicht starten:' + "`r`n`r`n" + $msg), 'PV-Board Dateien')
}
