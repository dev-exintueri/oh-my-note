export function StatusBar(props: {
  folderName: string;
  branch: string;
  serverOn: boolean;
  pagePath: string;
}): JSX.Element {
  return (
    <footer className="statusbar" data-testid="status-bar">
      <span>{props.folderName}</span>
      <span>{props.branch}</span>
      <span>server: {props.serverOn ? "on" : "off"}</span>
      <span>{props.pagePath}</span>
    </footer>
  );
}
