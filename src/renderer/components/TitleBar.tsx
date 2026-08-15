import { useEffect, useState, type FormEvent } from "react";

export type WizardValues = {
  githubUrl: string;
  startCommand: string;
  origin: string;
  frontendPath: string;
};

export function TitleBar(props: {
  onOpen: () => void;
  onWizardSubmit: (values: WizardValues) => void;
  onServerStart: () => void | Promise<unknown>;
  onServerStop: () => void;
}) {
  const [wizardOpen, setWizardOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [githubUrl, setGithubUrl] = useState("");
  const [startCommand, setStartCommand] = useState("");
  const [origin, setOrigin] = useState("");
  const [frontendPath, setFrontendPath] = useState("");

  useEffect(() => {
    if (typeof window.api?.on !== "function") return;
    return window.api.on("events:server-exit", () => setRunning(false));
  }, []);

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    props.onWizardSubmit({ githubUrl, startCommand, origin, frontendPath });
    setWizardOpen(false);
  }

  return (
    <header className="titlebar">
      <button type="button" data-testid="title-new" onClick={() => setWizardOpen(true)}>
        New
      </button>
      <button type="button" data-testid="title-open" onClick={props.onOpen}>
        Open
      </button>
      <button
        type="button"
        data-testid="title-server"
        onClick={() => {
          if (running) {
            props.onServerStop();
            setRunning(false);
          } else {
            setRunning(true);
            void Promise.resolve(props.onServerStart()).catch(() => setRunning(false));
          }
        }}
      >
        {running ? "Stop" : "Start"}
      </button>
      <form className="wizard" hidden={!wizardOpen} onSubmit={handleSubmit}>
        <input
          data-testid="wizard-github"
          value={githubUrl}
          onChange={(event) => setGithubUrl(event.target.value)}
          placeholder="githubUrl"
        />
        <input
          data-testid="wizard-start"
          value={startCommand}
          onChange={(event) => setStartCommand(event.target.value)}
          placeholder="startCommand"
        />
        <input
          data-testid="wizard-origin"
          value={origin}
          onChange={(event) => setOrigin(event.target.value)}
          placeholder="origin"
        />
        <input
          data-testid="wizard-frontend"
          value={frontendPath}
          onChange={(event) => setFrontendPath(event.target.value)}
          placeholder="frontendPath"
        />
        <button type="submit" data-testid="wizard-submit">
          Create
        </button>
      </form>
    </header>
  );
}
