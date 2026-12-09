/**
 * TD-094: the Touch ID section. Arming a lock this machine cannot open is
 * the failure worth preventing, so the prompt comes before the write —
 * and turning a lock off is never gated behind anything.
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { ThunderBiometricStatus } from "../../../../../preload/thunder-api";
import type { ThunderSettings } from "../../../../../shared/settings";

const invalidateQueries = vi.fn(async () => {});
let status: ThunderBiometricStatus = { supported: true, remembered: true };

vi.mock("../../../api/cache", () => ({
  queryClient: { invalidateQueries },
}));

vi.mock("../../../hooks/useBiometric", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../hooks/useBiometric")>()),
  useBiometricStatus: () => status,
}));

const SettingsModal = (await import("../SettingsModal")).default;
const { ThemeProvider } = await import("../../ThemeProvider");

const SETTINGS: ThunderSettings = {
  apiUrl: "https://halo.example/",
  downloadFolder: "/tmp/Thunder",
  contextUrl: "https://ctx.example/v1",
  chatEnabled: false,
  requireTouchIdOnLaunch: false,
  theme: "original",
};

let settingsSet: ReturnType<typeof vi.fn>;
let prompt: ReturnType<typeof vi.fn>;
let forget: ReturnType<typeof vi.fn>;

let onHide: Mock<() => void>;

async function open(settings = SETTINGS): Promise<void> {
  window.thunder = {
    settings: {
      getAll: vi.fn(async () => settings),
      set: settingsSet,
    },
    auth: { biometric: { prompt, forget, status: vi.fn() } },
  } as unknown as typeof window.thunder;
  render(
    <ThemeProvider initialPreference={settings.theme}>
      <SettingsModal show onHide={onHide} />
    </ThemeProvider>,
  );
  await waitFor(() => expect(screen.getByDisplayValue(settings.apiUrl)).toBeInTheDocument());
}

const toggle = (): HTMLElement => screen.getByLabelText("Require Touch ID on launch");
function save(): void {
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
}

beforeEach(() => {
  onHide = vi.fn();
  delete document.documentElement.dataset.theme;
  status = { supported: true, remembered: true };
  invalidateQueries.mockReset().mockResolvedValue(undefined);
  settingsSet = vi.fn(async () => {});
  prompt = vi.fn(async () => true);
  forget = vi.fn(async () => {});
});

describe("the launch-gate toggle", () => {
  it("is not rendered where Touch ID is unavailable", async () => {
    status = { supported: false, remembered: false, reason: "sensor" };

    await open();

    expect(screen.queryByLabelText("Require Touch ID on launch")).not.toBeInTheDocument();
  });

  it("says the gate guards an unlocked laptop rather than the credential file", async () => {
    await open();

    expect(screen.getByText(/unlocked laptop/i)).toBeInTheDocument();
    expect(screen.getByText(/does not protect the credential file/i)).toBeInTheDocument();
  });

  it("prompts before arming, and persists once the prompt passes", async () => {
    await open();

    fireEvent.click(toggle());

    await waitFor(() => expect(toggle()).toBeChecked());
    expect(prompt).toHaveBeenCalledTimes(1);

    save();
    await waitFor(() =>
      expect(settingsSet).toHaveBeenCalledWith("requireTouchIdOnLaunch", true)
    );
  });

  it("writes nothing when the prompt is dismissed", async () => {
    prompt.mockResolvedValue(false);
    await open();

    fireEvent.click(toggle());

    await waitFor(() => expect(prompt).toHaveBeenCalled());
    expect(toggle()).not.toBeChecked();

    // Edit an unrelated field so the save definitely writes something —
    // otherwise "wrote nothing" would pass on an inert save.
    fireEvent.change(screen.getByDisplayValue(SETTINGS.apiUrl), {
      target: { value: "https://halo-other.example/" },
    });
    save();
    await waitFor(() => expect(settingsSet).toHaveBeenCalledWith("apiUrl", expect.any(String)));
    expect(settingsSet).not.toHaveBeenCalledWith("requireTouchIdOnLaunch", expect.anything());
  });

  it("disarms with no prompt at all", async () => {
    await open({ ...SETTINGS, requireTouchIdOnLaunch: true });

    fireEvent.click(toggle());

    await waitFor(() => expect(toggle()).not.toBeChecked());
    expect(prompt).not.toHaveBeenCalled();

    save();
    await waitFor(() =>
      expect(settingsSet).toHaveBeenCalledWith("requireTouchIdOnLaunch", false)
    );
  });
});

describe("forgetting the remembered password", () => {
  it("is offered only when one is remembered", async () => {
    status = { supported: true, remembered: false };

    await open();

    expect(
      screen.queryByRole("button", { name: "Forget my remembered password" })
    ).not.toBeInTheDocument();
  });

  it("deletes it and re-reads the status", async () => {
    await open();

    fireEvent.click(screen.getByRole("button", { name: "Forget my remembered password" }));

    await waitFor(() => expect(forget).toHaveBeenCalledTimes(1));
    expect(invalidateQueries).toHaveBeenCalled();
  });
});

describe("the Appearance picker (TD-112)", () => {
  const appliedTheme = (): string | undefined => document.documentElement.dataset.theme;
  const choice = (name: string): HTMLElement => screen.getByRole("radio", { name });

  it("offers System, Original, Light and Dark in that order, with the saved one selected", async () => {
    await open({ ...SETTINGS, theme: "light" });

    const radios = within(screen.getByRole("group", { name: "Appearance" })).getAllByRole("radio");
    expect(radios.map((radio) => (radio as HTMLInputElement).labels?.[0]?.textContent)).toEqual([
      "System",
      "Original",
      "Light",
      "Dark",
    ]);
    expect(choice("Light")).toBeChecked();
  });

  it("re-themes the app as soon as a segment is chosen, without saving", async () => {
    await open();

    fireEvent.click(choice("Dark"));

    expect(appliedTheme()).toBe("dark");
    expect(settingsSet).not.toHaveBeenCalled();
  });

  it("persists the chosen theme on Save", async () => {
    await open();

    fireEvent.click(choice("Light"));
    save();

    await waitFor(() => expect(settingsSet).toHaveBeenCalledWith("theme", "light"));
    expect(onHide).toHaveBeenCalled();
    expect(appliedTheme()).toBe("light");
  });

  it("does not rewrite a theme that did not change", async () => {
    await open({ ...SETTINGS, theme: "dark" });

    save();

    await waitFor(() => expect(onHide).toHaveBeenCalled());
    expect(settingsSet).not.toHaveBeenCalledWith("theme", expect.anything());
  });

  it("restores the saved theme on Cancel", async () => {
    await open({ ...SETTINGS, theme: "light" });

    fireEvent.click(choice("Dark"));
    expect(appliedTheme()).toBe("dark");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(appliedTheme()).toBe("light");
    expect(settingsSet).not.toHaveBeenCalled();
    expect(onHide).toHaveBeenCalled();
  });

  it("restores the saved theme when the modal is closed with its close button", async () => {
    await open();

    fireEvent.click(choice("Light"));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(appliedTheme()).toBe("original");
  });
});

describe("the Appearance picker around load and save (TD-112)", () => {
  const appliedTheme = (): string | undefined => document.documentElement.dataset.theme;

  it("keeps a theme previewed before the settings load, and Save still persists it", async () => {
    let resolveSettings: (settings: ThunderSettings) => void = () => {};
    window.thunder = {
      settings: {
        getAll: vi.fn(() => new Promise<ThunderSettings>((resolve) => (resolveSettings = resolve))),
        set: settingsSet,
      },
      auth: { biometric: { prompt, forget, status: vi.fn() } },
    } as unknown as typeof window.thunder;
    render(
      <ThemeProvider initialPreference="original">
        <SettingsModal show onHide={onHide} />
      </ThemeProvider>,
    );

    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    resolveSettings(SETTINGS);
    await waitFor(() => expect(screen.getByDisplayValue(SETTINGS.apiUrl)).toBeInTheDocument());

    expect(screen.getByRole("radio", { name: "Dark" })).toBeChecked();
    expect(appliedTheme()).toBe("dark");
    save();
    await waitFor(() => expect(settingsSet).toHaveBeenCalledWith("theme", "dark"));
  });

  it("does not revert the preview when the modal is dismissed during a Save", async () => {
    let finishSave: () => void = () => {};
    settingsSet.mockImplementation(() => new Promise<void>((resolve) => (finishSave = resolve)));
    await open();

    fireEvent.click(screen.getByRole("radio", { name: "Light" }));
    save();
    await waitFor(() => expect(settingsSet).toHaveBeenCalledWith("theme", "light"));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(appliedTheme()).toBe("light");
    expect(onHide).not.toHaveBeenCalled();

    finishSave();
    await waitFor(() => expect(onHide).toHaveBeenCalled());
    expect(appliedTheme()).toBe("light");
  });
});
