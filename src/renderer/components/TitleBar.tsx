export function TitleBar(props: {
  serverEnabled: boolean;
  running: boolean;
  onServerStart: () => void | Promise<unknown>;
  onServerStop: () => void;
  onOpenGuide: () => void;
  onOpenSettings: () => void;
}): JSX.Element {
  const isMac = window.api?.platform === "darwin";

  return (
    <header className={isMac ? "titlebar titlebar--mac" : "titlebar"}>
      <button
        type="button"
        data-testid="title-server"
        disabled={!props.serverEnabled}
        onClick={() => {
          if (props.running) {
            props.onServerStop();
          } else {
            void Promise.resolve(props.onServerStart());
          }
        }}
      >
        {props.running ? "Stop" : "Start"}
      </button>
      <button type="button" className="title-guide" data-testid="title-guide" onClick={props.onOpenGuide}>
        Search
      </button>
      <button type="button" data-testid="title-settings" aria-label="Settings" onClick={props.onOpenSettings}>
        ⚙
      </button>
    </header>
  );
}
