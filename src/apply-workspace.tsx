import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { loadWorkspacesForPlatform } from "./utils/storage";
import { applyWorkspace, currentPlatform } from "./utils/platform";
import { Workspace } from "./types";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function ApplyWorkspace() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadWorkspacesForPlatform(currentPlatform())
      .then((ws) => {
        setWorkspaces(
          ws.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      })
      .finally(() => setIsLoading(false));
  }, []);

  async function handleApply(workspace: Workspace) {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Applying "${workspace.name}"…`,
      message: `${workspace.windows.length} window${workspace.windows.length === 1 ? "" : "s"}`,
    });
    try {
      await applyWorkspace(workspace);
      toast.style = Toast.Style.Success;
      toast.title = `"${workspace.name}" applied`;
      toast.message = undefined;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to apply workspace";
      toast.message = String(error);
    }
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search workspaces…">
      {workspaces.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.Desktop}
          title="No workspaces yet"
          description="Use the Capture Workspace command to save your current window layout."
        />
      ) : (
        workspaces.map((ws) => (
          <List.Item
            key={ws.id}
            icon={{ source: Icon.Desktop, tintColor: Color.Blue }}
            title={ws.name}
            subtitle={`${ws.windows.length} window${ws.windows.length === 1 ? "" : "s"}`}
            accessories={[{ text: formatDate(ws.createdAt) }]}
            actions={
              <ActionPanel>
                <Action
                  title="Apply Workspace"
                  icon={{ source: Icon.Play, tintColor: Color.Green }}
                  onAction={() => handleApply(ws)}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
