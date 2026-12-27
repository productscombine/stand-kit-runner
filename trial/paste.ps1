$ErrorActionPreference = 'Continue'
New-Item -ItemType Directory -Force C:\t | Out-Null
Invoke-WebRequest -UseBasicParsing https://github.com/microsoft/terminal/releases/download/v1.25.3551.0/Microsoft.WindowsTerminal_1.25.3551.0_x64.zip -OutFile C:\t\wt.zip
Expand-Archive C:\t\wt.zip C:\t\wt; $dir = (Get-ChildItem C:\t\wt -Directory)[0].FullName; $wt = "$dir\wt.exe"; Get-ChildItem $dir -Filter *.exe | ForEach-Object { "EXE $($_.Name)" }
New-Item "$dir\.portable" -ItemType File | Out-Null; New-Item -ItemType Directory -Force "$dir\settings" | Out-Null
'{ "disabledProfileSources": [], "firstWindowPreference": "defaultProfile", "warning.confirmCloseAllTabs": false, "profiles": { "defaults": { "closeOnExit": "always", "historySize": 9001 } }, "actions": [ { "command": { "action": "copy", "singleLine": false }, "keys": "ctrl+c" }, { "command": "paste", "keys": "ctrl+v" } ] }' | Set-Content -Encoding ascii "$dir\settings\settings.json"
Copy-Item trial\app.js C:\t\app.js; $node = (Get-Command node).Source
$src = @'
using System; using System.Runtime.InteropServices;
public static class ScreenOf {
  [DllImport("kernel32.dll")] static extern bool FreeConsole();
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool AttachConsole(uint pid);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern IntPtr CreateFileW(string n, uint a, uint s, IntPtr sa, uint c, uint f, IntPtr t);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] struct COORD { public short X; public short Y; }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public short L; public short T; public short R; public short B; }
  [StructLayout(LayoutKind.Sequential)] struct INFO { public COORD Size; public COORD Cur; public ushort Attr; public RECT Win; public COORD Max; }
  [DllImport("kernel32.dll")] static extern bool GetConsoleScreenBufferInfo(IntPtr h, out INFO i);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern bool ReadConsoleOutputCharacterW(IntPtr h, char[] b, uint len, COORD at, out uint read);
  public static string Read(uint pid) {
    FreeConsole();
    if (!AttachConsole(pid)) return "ATTACH-FAILED " + Marshal.GetLastWin32Error();
    IntPtr h = CreateFileW("CONOUT$", 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
    if (h == new IntPtr(-1)) { FreeConsole(); return "CONOUT-FAILED"; }
    INFO i; var sb = new System.Text.StringBuilder();
    if (GetConsoleScreenBufferInfo(h, out i)) {
      int w = i.Size.X; var buf = new char[w];
      for (short y = i.Win.T; y <= i.Win.B; y++) {
        uint n; var at = new COORD(); at.X = 0; at.Y = y;
        if (ReadConsoleOutputCharacterW(h, buf, (uint)w, at, out n)) { var t = new string(buf, 0, (int)Math.Min(n, (uint)w)).TrimEnd(); if (t.Length > 0) sb.AppendLine(t); }
      }
    } else sb.Append("INFO-FAILED");
    CloseHandle(h); FreeConsole();
    return sb.ToString();
  }
}
'@
Add-Type -TypeDefinition $src
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class W { [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Ri, B; } [StructLayout(LayoutKind.Sequential)] public struct PL { public int len, flags, show; public int x1, y1, x2, y2; public R n; }
 [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr h, ref PL p); [DllImport("user32.dll")] static extern bool SetWindowPlacement(IntPtr h, ref PL p); [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
 public static string Rect(IntPtr h) { R r; GetWindowRect(h, out r); return r.L + "," + r.T + "," + r.Ri + "," + r.B; }
 public static bool Park(IntPtr h) { var p = new PL(); p.len = Marshal.SizeOf(p); GetWindowPlacement(h, ref p); int w = p.n.Ri - p.n.L, t = p.n.B - p.n.T; p.n.L = 80; p.n.T = 60; p.n.Ri = 80 + w; p.n.B = 60 + t; p.show = 7; p.flags = 0; return SetWindowPlacement(h, ref p); } delegate bool P(IntPtr h, IntPtr l); [DllImport("user32.dll")] static extern bool EnumWindows(P p, IntPtr l); [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder b, int n);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder b, int n); [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h); [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 public static List<string> All() { var r = new List<string>(); EnumWindows((h, l) => { if (!IsWindowVisible(h)) return true; var t = new StringBuilder(300); var c = new StringBuilder(300); GetWindowTextW(h, t, 300); GetClassNameW(h, c, 300); uint p; GetWindowThreadProcessId(h, out p); var s = c.ToString(); if (s.Contains("CASCADIA") || s.Contains("ConsoleWindow")) r.Add(h.ToInt64() + "|" + s + "|" + t + "|min=" + IsIconic(h) + "|pid=" + p); return true; }, IntPtr.Zero); return r; } }
'@
function Show-Windows($w) { Write-Output "WINDOWS $w"; [W]::All() | ForEach-Object { "  $_" } }
function Hwnd($title) { $l = [W]::All() | Where-Object { $_ -match [regex]::Escape("|$title|") } | Select-Object -First 1; if ($l) { [IntPtr][int64]($l.Split('|')[0]) } }
function Try-Paste($name, $title) {
  $h = Hwnd $title; if (-not $h) { "PASTE $name no window «$title»"; return }
  $code = ('A1b2C3d4E5' * 18) + '#' + ('z9Y8x7W6' * 6); Set-Clipboard -Value $code; Start-Sleep -Milliseconds 500
  [W]::ShowWindow($h, 9) | Out-Null; [System.Windows.Forms.SendKeys]::SendWait('%'); [W]::SetForegroundWindow($h) | Out-Null; Start-Sleep 2; "FRONT $name $([W]::GetForegroundWindow() -eq $h)"
  Remove-Item "C:\t\$name.keys" -ErrorAction SilentlyContinue; [System.Windows.Forms.SendKeys]::SendWait('^v'); Start-Sleep 3
  $k = [string](Get-Content "C:\t\$name.keys" -Raw -ErrorAction SilentlyContinue); $flat = $k -replace '"\s*"', ''; $whole = $flat.Contains($code); $head = $k.Substring(0, [Math]::Min(120, $k.Length)); "PASTE $name whole=$whole raw=$head"
  [W]::ShowWindow($h, 6) | Out-Null
}
$env:TRIAL_DIRTY = 'parent'
"@set TRIAL_MARK=yes`r`n@`"$node`" C:\t\app.js a" | Set-Content -Encoding ascii C:\t\a.cmd
cmd /d /s /c "start `"Seat A`" /min `"$wt`" --pos 9000,9000 -w new --title `"Seat A`" --suppressApplicationTitle -d C:\t C:\t\a.cmd"
$env:TRIAL_DIRTY = 'second'
$h = $null; $fg0 = [W]::GetForegroundWindow(); $seen = @(); foreach ($i in 1..300) { $f = [W]::GetForegroundWindow(); $h = Hwnd 'Seat A'; if ($h) { $seen += "rect=$([W]::Rect($h)) front=$($f -eq $h)"; if ($i -gt 1 -and $seen.Count -ge 6) { break } }; Start-Sleep -Milliseconds 40 }
$seen | ForEach-Object { "T1 $_" }; "T2 park $([W]::Park($h))"; Start-Sleep 2; "T3 $([W]::All() -match 'Seat A') rect=$([W]::Rect($h)) front=$([W]::GetForegroundWindow() -eq $h) kept=$([W]::GetForegroundWindow() -eq $fg0)"; [W]::ShowWindow($h, 9) | Out-Null; Start-Sleep 1; "T4 restored rect=$([W]::Rect($h))"; [W]::ShowWindow($h, 6) | Out-Null

# a second program goes into the window that is down already: does it come up or take the front?
Start-Process notepad; Start-Sleep 3; $np = (Get-Process notepad | Select-Object -First 1).MainWindowHandle; [System.Windows.Forms.SendKeys]::SendWait('%'); [W]::SetForegroundWindow($np) | Out-Null; [System.Windows.Forms.SendKeys]::SendWait('typing'); Start-Sleep -Milliseconds 300
function Watch-It($what, $title, $n) { $up = 0; $front = 0; $lost = 0; foreach ($i in 1..$n) { foreach ($l in [W]::All()) { if ($l -match 'CASCADIA' -and $l -notmatch 'hosted-compute|powershell') { $q = [IntPtr][int64]($l.Split('|')[0]); if ($l -match 'min=False') { $up += 1 }; if ([W]::GetForegroundWindow() -eq $q) { $front += 1 } } }; if ([W]::GetForegroundWindow() -ne $np) { $lost += 1 }; Start-Sleep -Milliseconds 20 }; "WATCH $what up=$up front=$front frontlost=$lost of $n" }
"NOTEPAD front=$([W]::GetForegroundWindow() -eq $np)"
Watch-It 'quiet' '' 30
cmd /d /s /c "start `"x`" /min `"$wt`" -w izw new-tab --title `"Seat N1`" --suppressApplicationTitle -d C:\t `"$node`" C:\t\app.js n1"
Watch-It 'new named window' '' 150; [W]::All() | ForEach-Object { "  $_" }
foreach ($l in [W]::All()) { if ($l -match 'Seat N1') { [W]::Park([IntPtr][int64]($l.Split('|')[0])) | Out-Null } }; Start-Sleep 1; [W]::SetForegroundWindow($np) | Out-Null; [System.Windows.Forms.SendKeys]::SendWait('typing'); "NOTEPAD front=$([W]::GetForegroundWindow() -eq $np)"
cmd /d /s /c "start `"x`" /min `"$wt`" -w izw new-tab --title `"Seat N2`" --suppressApplicationTitle -d C:\t `"$node`" C:\t\app.js n2"
Watch-It 'tab into the window that is down' '' 200; Show-Windows 'after the tab'
foreach ($n in 'n1','n2') { $p = Get-Content "C:\t\$n.pid" -ErrorAction SilentlyContinue; if ($p) { "SCREEN $n $([ScreenOf]::Read([uint32]$p))" } else { "SCREEN $n NONE" } }
taskkill /PID (Get-Content C:\t\n1.pid) /T /F | Out-Null; Start-Sleep 2; Show-Windows 'after the end of n1'
exit 0
