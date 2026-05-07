import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useState } from "react";
import {
  deleteWorkspace,
  loadWorkspacesForPlatform,
  renameWorkspace,
} from "./utils/storage";
import { applyWorkspace, currentPlatform } from "./utils/platform";
import { Workspace } from "./types";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function RenameForm({
  workspace,
  onRenamed,
}: {
  workspace: Workspace;
  onRenamed: () => void;
}) {
  const { pop } = useNavigation();
  const [nameError, setNameError] = useState<string | undefined>();

  async function handleSubmit(values: { name: string }) {
    const name = values.name.trim();
    if (!name) {
      setNameError("Name is required");
      return;
    }
    await renameWorkspace(workspace.id, name);
    await showToast({ style: Toast.Style.Success, title: "Workspace renamed" });
    onRenamed();
    pop();
  }

  return (
    <Form
      navigationTitle="Rename Workspace"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="New Name"
        defaultValue={workspace.name}
        error={nameError}
        onChange={() => setNameError(undefined)}
        autoFocus
      />
    </Form>
  );
}

export default function ManageWorkspaces() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const { push } = useNavigation();

  async function refresh() {
    setIsLoading(true);
    const ws = await loadWorkspacesForPlatform(currentPlatform());
    // Newest first
    setWorkspaces(
      ws.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    );
    setIsLoading(false);
  }

  useEffect(() => {
    refresh();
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

  async function handleDelete(workspace: Workspace) {
    const confirmed = await confirmAlert({
      title: `Delete "${workspace.name}"?`,
      message: "This cannot be undone.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    await deleteWorkspace(workspace.id);
    await showToast({ style: Toast.Style.Success, title: "Workspace deleted" });
    await refresh();
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter workspaces…">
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
            icon={Icon.Desktop}
            title={ws.name}
            subtitle={`${ws.windows.length} window${ws.windows.length === 1 ? "" : "s"}`}
            accessories={[
              { text: formatDate(ws.createdAt), tooltip: "Captured at" },
            ]}
            actions={
              <ActionPanel>
                <Action
                  title="Apply Workspace"
                  icon={{ source: Icon.Play, tintColor: Color.Green }}
                  onAction={() => handleApply(ws)}
                />
                <Action
                  title="Rename"
                  icon={Icon.Pencil}
                  onAction={() =>
                    push(<RenameForm workspace={ws} onRenamed={refresh} />)
                  }
                />
                <Action
                  title="Delete"
                  icon={{ source: Icon.Trash, tintColor: Color.Red }}
                  style={Action.Style.Destructive}
                  onAction={() => handleDelete(ws)}
                  shortcut={{ modifiers: ["ctrl"], key: "x" }}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
