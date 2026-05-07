import { runPowerShellScript } from "@raycast/utils";
import { WindowSnapshot, Workspace } from "../types";

/**
 * PowerShell C# snippet that enumerates all visible top-level windows, reads
 * their positions/sizes and the executable behind each one, then emits JSON.
 */
const CAPTURE_SCRIPT = `
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

public class WindowEnumerator {
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
    [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr hWnd);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

    public static List<WindowInfo> GetWindows() {
        var list = new List<WindowInfo>();
        EnumWindows((hWnd, _) => {
            if (!IsWindowVisible(hWnd)) return true;
            if (GetParent(hWnd) != IntPtr.Zero) return true;
            int len = GetWindowTextLength(hWnd);
            if (len == 0) return true;
            // Filter out windows that are cloaked (e.g. UWP background apps)
            int cloaked = 0;
            DwmGetWindowAttribute(hWnd, 14, out cloaked, sizeof(int));
            if (cloaked != 0) return true;
            var sb = new StringBuilder(len + 1);
            GetWindowText(hWnd, sb, sb.Capacity);
            string title = sb.ToString();
            if (string.IsNullOrWhiteSpace(title)) return true;
            RECT rect;
            GetWindowRect(hWnd, out rect);
            uint pid;
            GetWindowThreadProcessId(hWnd, out pid);
            string exePath = "";
            string appName = "";
            try {
                var proc = Process.GetProcessById((int)pid);
                exePath = proc.MainModule?.FileName ?? "";
                appName = proc.ProcessName;
            } catch {}
            list.Add(new WindowInfo {
                Title = title,
                AppName = appName,
                ExePath = exePath,
                X = rect.Left, Y = rect.Top,
                Width = rect.Right - rect.Left,
                Height = rect.Bottom - rect.Top
            });
            return true;
        }, IntPtr.Zero);
        return list;
    }
}

public class WindowInfo {
    public string Title;
    public string AppName;
    public string ExePath;
    public int X, Y, Width, Height;
}
"@ -ErrorAction SilentlyContinue

$windows = [WindowEnumerator]::GetWindows()
$json = $windows | Where-Object { $_.Width -gt 0 -and $_.Height -gt 0 } | ForEach-Object {
    [PSCustomObject]@{
        windowTitle    = $_.Title
        appName        = $_.AppName
        executablePath = $_.ExePath
        x              = $_.X
        y              = $_.Y
        width          = $_.Width
        height         = $_.Height
    }
} | ConvertTo-Json -Depth 3
if (-not $json) { Write-Output "[]" } else { Write-Output $json }
`;

interface RawWindowData {
  windowTitle: string;
  appName: string;
  executablePath: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export async function captureWindows(): Promise<WindowSnapshot[]> {
  const output = await runPowerShellScript(CAPTURE_SCRIPT, { timeout: 15000 });
  const raw = JSON.parse(output.trim() || "[]") as
    | RawWindowData
    | RawWindowData[];
  const items = Array.isArray(raw) ? raw : [raw];
  return items
    .filter((w) => w.executablePath && w.width > 0 && w.height > 0)
    .map((w) => ({
      appName: w.appName,
      windowTitle: w.windowTitle,
      executablePath: w.executablePath,
      bounds: { x: w.x, y: w.y, width: w.width, height: w.height },
    }));
}

/**
 * PowerShell script that, for a given JSON workspace definition:
 *  1. Launches any exe that isn't already running (all in parallel via Start-Process).
 *  2. Waits briefly for processes to appear.
 *  3. Repositions all matching windows using MoveWindow.
 */
function buildApplyScript(workspace: Workspace): string {
  const windowsJson = JSON.stringify(workspace.windows).replace(/"/g, '\\"');
  return `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public class WindowMover {
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);
    [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
    [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr hWnd);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    public static void MoveWindowForProcess(string exePath, string title, int x, int y, int w, int h) {
        string exeName = System.IO.Path.GetFileNameWithoutExtension(exePath).ToLower();
        EnumWindows((hWnd, _) => {
            if (!IsWindowVisible(hWnd)) return true;
            if (GetParent(hWnd) != IntPtr.Zero) return true;
            int len = GetWindowTextLength(hWnd);
            if (len == 0) return true;
            int cloaked = 0;
            DwmGetWindowAttribute(hWnd, 14, out cloaked, sizeof(int));
            if (cloaked != 0) return true;
            var sb = new StringBuilder(len + 1);
            GetWindowText(hWnd, sb, sb.Capacity);
            uint pid;
            GetWindowThreadProcessId(hWnd, out pid);
            try {
                var proc = System.Diagnostics.Process.GetProcessById((int)pid);
                string procName = proc.ProcessName.ToLower();
                string procExe = "";
                try { procExe = proc.MainModule?.FileName ?? ""; } catch {}
                bool matchByPath = !string.IsNullOrEmpty(procExe) && procExe.ToLower() == exePath.ToLower();
                bool matchByName = procName == exeName;
                if (matchByPath || matchByName) {
                    MoveWindow(hWnd, x, y, w, h, true);
                }
            } catch {}
            return true;
        }, IntPtr.Zero);
    }
}
"@ -ErrorAction SilentlyContinue

$workspaceWindows = '${windowsJson}' | ConvertFrom-Json

# Launch apps that are not running — all in parallel
$workspaceWindows | ForEach-Object {
    $exePath = $_.executablePath
    if (-not $exePath) { return }
    $exeName = [System.IO.Path]::GetFileNameWithoutExtension($exePath)
    $running = Get-Process -Name $exeName -ErrorAction SilentlyContinue
    if (-not $running) {
        Start-Process -FilePath $exePath -ErrorAction SilentlyContinue
    }
}

# Brief wait to give apps time to create their windows
Start-Sleep -Milliseconds 2500

# Reposition all windows (parallel via foreach)
$workspaceWindows | ForEach-Object {
    $w = $_
    if (-not $w.executablePath) { return }
    [WindowMover]::MoveWindowForProcess($w.executablePath, $w.windowTitle, $w.bounds.x, $w.bounds.y, $w.bounds.width, $w.bounds.height)
}

Write-Output "done"
`;
}

export async function applyWorkspace(workspace: Workspace): Promise<void> {
  const script = buildApplyScript(workspace);
  await runPowerShellScript(script, { timeout: 30000 });
}
