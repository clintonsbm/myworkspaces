export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WindowSnapshot {
  appName: string;
  windowTitle: string;
  /** Windows only: absolute path to the executable */
  executablePath?: string;
  /** macOS only: app bundle identifier */
  bundleId?: string;
  bounds: WindowBounds;
}

export type WorkspacePlatform = "windows" | "macos";

export interface Workspace {
  id: string;
  name: string;
  createdAt: string;
  platform: WorkspacePlatform;
  windows: WindowSnapshot[];
}
