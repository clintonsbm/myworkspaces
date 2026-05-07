import { LocalStorage } from "@raycast/api";
import { Workspace, WorkspacePlatform } from "../types";

const STORAGE_KEY = "workspaces";

export async function loadWorkspaces(): Promise<Workspace[]> {
  const raw = await LocalStorage.getItem<string>(STORAGE_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as Workspace[];
  } catch {
    return [];
  }
}

export async function saveWorkspaces(workspaces: Workspace[]): Promise<void> {
  await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(workspaces));
}

export async function addWorkspace(workspace: Workspace): Promise<void> {
  const existing = await loadWorkspaces();
  existing.push(workspace);
  await saveWorkspaces(existing);
}

export async function deleteWorkspace(id: string): Promise<void> {
  const existing = await loadWorkspaces();
  await saveWorkspaces(existing.filter((w) => w.id !== id));
}

export async function renameWorkspace(
  id: string,
  newName: string,
): Promise<void> {
  const existing = await loadWorkspaces();
  const workspace = existing.find((w) => w.id === id);
  if (workspace) {
    workspace.name = newName;
    await saveWorkspaces(existing);
  }
}

export async function loadWorkspacesForPlatform(
  platform: WorkspacePlatform,
): Promise<Workspace[]> {
  const all = await loadWorkspaces();
  return all.filter((w) => w.platform === platform);
}
