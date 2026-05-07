import {
  Action,
  ActionPanel,
  Form,
  showToast,
  Toast,
  popToRoot,
} from "@raycast/api";
import { useState } from "react";
import { addWorkspace } from "./utils/storage";
import { captureWindows, currentPlatform } from "./utils/platform";
import { Workspace } from "./types";

export default function CaptureWorkspace() {
  const [nameError, setNameError] = useState<string | undefined>();

  async function handleSubmit(values: { name: string }) {
    const name = values.name.trim();
    if (!name) {
      setNameError("Name is required");
      return;
    }

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Capturing windows…",
    });

    try {
      const windows = await captureWindows();

      if (windows.length === 0) {
        toast.style = Toast.Style.Failure;
        toast.title = "No windows found";
        toast.message = "Make sure you have visible windows open.";
        return;
      }

      const workspace: Workspace = {
        id: `${Date.now()}`,
        name,
        createdAt: new Date().toISOString(),
        platform: currentPlatform(),
        windows,
      };

      await addWorkspace(workspace);

      toast.style = Toast.Style.Success;
      toast.title = "Workspace saved";
      toast.message = `"${name}" — ${windows.length} window${windows.length === 1 ? "" : "s"}`;

      await popToRoot();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Capture failed";
      toast.message = String(error);
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Capture Workspace"
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Workspace Name"
        placeholder="e.g. Work Setup, Morning Layout"
        error={nameError}
        onChange={() => setNameError(undefined)}
        autoFocus
      />
      <Form.Description
        title="What happens"
        text="Captures all visible windows — their positions, sizes, and applications — and saves them under this name."
      />
    </Form>
  );
}
