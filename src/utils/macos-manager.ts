import {
  WindowManagement,
  environment,
  open,
  showToast,
  Toast,
} from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { WindowSnapshot, Workspace } from "../types";

// ---------------------------------------------------------------------------
// Capture
// ---------------------------------------------------------------------------

const CAPTURE_APPLESCRIPT = `
set windowList to {}
tell application "System Events"
  set appList to (every process whose visible is true)
  repeat with proc in appList
    set appName to name of proc
    set bundleId to bundle identifier of proc
    repeat with win in windows of proc
      try
        set winTitle to name of win
        set winPos to position of win
        set winSize to size of win
        set winX to item 1 of winPos
        set winY to item 2 of winPos
        set winW to item 1 of winSize
        set winH to item 2 of winSize
        set end of windowList to (appName & "|||" & bundleId & "|||" & winTitle & "|||" & winX & "|||" & winY & "|||" & winW & "|||" & winH)
      end try
    end repeat
  end repeat
end tell
set output to ""
repeat with entry in windowList
  set output to output & entry & "\n"
end repeat
return output
`;

function parseAppleScriptCapture(raw: string): WindowSnapshot[] {
  return raw
    .split("\n")
    .filter((line) => line.includes("|||"))
    .map((line) => {
      const parts = line.split("|||");
      if (parts.length < 7) return null;
      const [appName, bundleId, windowTitle, x, y, width, height] = parts;
      return {
        appName: appName.trim(),
        bundleId: bundleId.trim(),
        windowTitle: windowTitle.trim(),
        bounds: {
          x: parseInt(x, 10),
          y: parseInt(y, 10),
          width: parseInt(width, 10),
          height: parseInt(height, 10),
        },
      } as WindowSnapshot;
    })
    .filter((w): w is WindowSnapshot => w !== null && w.bounds.width > 0);
}

export async function captureWindows(): Promise<WindowSnapshot[]> {
  // Try WindowManagement API first (requires Raycast Pro)
  if (environment.canAccess(WindowManagement)) {
    try {
      const windows = await WindowManagement.getWindowsOnActiveDesktop();
      return windows
        .filter((w) => w.positionable && w.bounds && w.bounds !== "fullscreen")
        .map((w) => {
          const b = w.bounds as {
            position: { x: number; y: number };
            size: { width: number; height: number };
          };
          return {
            appName: w.application?.name ?? "Unknown",
            windowTitle: w.application?.name ?? "",
            bundleId: w.application?.bundleId,
            bounds: {
              x: b.position.x,
              y: b.position.y,
              width: b.size.width,
              height: b.size.height,
            },
          };
        });
    } catch {
      // fall through to AppleScript
    }
  }

  // Fallback: AppleScript
  const raw = await runAppleScript(CAPTURE_APPLESCRIPT, { timeout: 15000 });
  return parseAppleScriptCapture(raw);
}

// ---------------------------------------------------------------------------
// Apply
// ---------------------------------------------------------------------------

function buildAppleScriptReposition(windows: WindowSnapshot[]): string {
  const commands = windows
    .filter((w) => w.bundleId && w.windowTitle)
    .map(
      (w) => `
  try
    tell application id "${w.bundleId}"
      repeat with win in windows
        if name of win is "${w.windowTitle.replace(/"/g, '\\"')}" then
          set position of win to {${w.bounds.x}, ${w.bounds.y}}
          set size of win to {${w.bounds.width}, ${w.bounds.height}}
        end if
      end repeat
    end tell
  end try`,
    )
    .join("\n");

  return `tell application "System Events"\n${commands}\nend tell`;
}

export async function applyWorkspace(workspace: Workspace): Promise<void> {
  // Launch all apps in parallel first
  await Promise.all(
    workspace.windows.map(async (w) => {
      if (w.bundleId) {
        try {
          await open(`/Applications/${w.appName}.app`, w.bundleId);
        } catch {
          // App might already be open or path doesn't match — open by bundleId
          try {
            await open(`raycast://open-application?bundleId=${w.bundleId}`);
          } catch {
            // Ignore launch errors — window may already be open
          }
        }
      }
    }),
  );

  // Brief pause for apps to create their windows
  await new Promise((resolve) => setTimeout(resolve, 2000));

  // Try WindowManagement API (Raycast Pro)
  if (environment.canAccess(WindowManagement)) {
    try {
      await applyWithWindowManagement(workspace);
      return;
    } catch {
      // fall through to AppleScript
    }
  }

  // Fallback: AppleScript repositioning
  try {
    const script = buildAppleScriptReposition(workspace.windows);
    await runAppleScript(script, { timeout: 20000 });
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not reposition windows",
      message:
        "Raycast Pro is required for window management. Apps were launched but windows were not repositioned.",
    });
  }
}

async function applyWithWindowManagement(workspace: Workspace): Promise<void> {
  const openWindows = await WindowManagement.getWindowsOnActiveDesktop();

  await Promise.all(
    workspace.windows.map(async (saved) => {
      const match = openWindows.find(
        (w) =>
          w.positionable &&
          (w.application?.bundleId === saved.bundleId ||
            w.application?.name === saved.appName),
      );
      if (match) {
        await WindowManagement.setWindowBounds({
          id: match.id,
          bounds: {
            position: { x: saved.bounds.x, y: saved.bounds.y },
            size: { width: saved.bounds.width, height: saved.bounds.height },
          },
        });
      }
    }),
  );
}
