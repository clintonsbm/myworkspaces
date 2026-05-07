import { platform } from "os";
import { WindowSnapshot, Workspace, WorkspacePlatform } from "../types";

export function currentPlatform(): WorkspacePlatform {
  return platform() === "win32" ? "windows" : "macos";
}

export async function captureWindows(): Promise<WindowSnapshot[]> {
  if (platform() === "win32") {
    const { captureWindows: capture } = await import("./windows-manager");
    return capture();
  } else {
    const { captureWindows: capture } = await import("./macos-manager");
    return capture();
  }
}

export async function applyWorkspace(workspace: Workspace): Promise<void> {
  if (platform() === "win32") {
    const { applyWorkspace: apply } = await import("./windows-manager");
    return apply(workspace);
  } else {
    const { applyWorkspace: apply } = await import("./macos-manager");
    return apply(workspace);
  }
}
