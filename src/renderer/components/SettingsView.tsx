import { useEffect } from "react";

export type SettingsValues = {
  githubUrl: string;
  startCommand: string;
  origin: string;
  ignoreText: string;
  frontendPath: string;
  githubToken: string;
  theme: "dark" | "light" | "system";
};

export function SettingsView(props: {
  mode: "welcome" | "create" | "edit";
  values: SettingsValues;
  error: string | null;
  onChange: (patch: Partial<SettingsValues>) => void;
  onWelcomeNew: () => void;
  onWelcomeOpen: () => void;
  onCreate: () => void;
  onBlurSave: () => void;
  onPickFrontend: () => void;
  onBack: () => void;
}): JSX.Element {
  useEffect(() => {
    if (props.mode !== "edit") return;
    function onKey(event: KeyboardEvent): void {
      if (event.key === "Escape") props.onBack();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props.mode, props.onBack]);

  return (
    <div className="settings-view" data-testid="settings-view">
      {props.error != null && (
        <p className="settings-error" data-testid="workspace-error">
          {props.error}
        </p>
      )}
      {props.mode === "welcome" ? (
        <div className="settings-welcome">
          <button type="button" data-testid="welcome-new" onClick={props.onWelcomeNew}>
            New Workspace
          </button>
          <button type="button" data-testid="welcome-open" onClick={props.onWelcomeOpen}>
            Open Workspace
          </button>
        </div>
      ) : (
        <form
          className="settings-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (props.mode === "create") props.onCreate();
          }}
        >
          <label>
            GitHub URL
            <input
              data-testid="wizard-github"
              value={props.values.githubUrl}
              onChange={(event) => props.onChange({ githubUrl: event.target.value })}
              onBlur={props.onBlurSave}
            />
          </label>
          <label>
            Start command
            <input
              data-testid="wizard-start"
              value={props.values.startCommand}
              onChange={(event) => props.onChange({ startCommand: event.target.value })}
              onBlur={props.onBlurSave}
            />
          </label>
          <label>
            Origin
            <input
              data-testid="wizard-origin"
              value={props.values.origin}
              onChange={(event) => props.onChange({ origin: event.target.value })}
              onBlur={props.onBlurSave}
            />
          </label>
          <label>
            Ignore
            <textarea
              data-testid="settings-ignore"
              value={props.values.ignoreText}
              onChange={(event) => props.onChange({ ignoreText: event.target.value })}
              onBlur={props.onBlurSave}
            />
          </label>
          <label>
            Frontend path
            <span className="settings-frontend-row">
              <input
                data-testid="wizard-frontend"
                value={props.values.frontendPath}
                onChange={(event) => props.onChange({ frontendPath: event.target.value })}
                onBlur={props.onBlurSave}
              />
              <button type="button" data-testid="settings-pick-frontend" onClick={props.onPickFrontend}>
                Browse
              </button>
            </span>
          </label>
          <label>
            GitHub token
            <input
              type="password"
              data-testid="settings-token"
              autoComplete="off"
              value={props.values.githubToken}
              onChange={(event) => props.onChange({ githubToken: event.target.value })}
              onBlur={props.onBlurSave}
            />
          </label>
          <label>
            Theme
            <select
              data-testid="settings-theme"
              value={props.values.theme}
              onChange={(event) =>
                props.onChange({ theme: event.target.value as SettingsValues["theme"] })
              }
            >
              <option value="dark">Dark Modern</option>
              <option value="light">Light+</option>
              <option value="system">System</option>
            </select>
          </label>
          {props.mode === "create" ? (
            <button type="submit" data-testid="wizard-submit">
              Create
            </button>
          ) : (
            <button type="button" data-testid="settings-back" onClick={props.onBack}>
              Back
            </button>
          )}
        </form>
      )}
    </div>
  );
}
