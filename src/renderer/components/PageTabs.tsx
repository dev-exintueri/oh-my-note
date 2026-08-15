export function PageTabs(props: {
  tabs: { id: string; path: string }[];
  activeId: string;
  onActivate: (id: string) => void;
  onAdd: () => void;
  onClose: (id: string) => void;
}) {
  return (
    <nav className="page-tabs">
      {props.tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          data-testid="page-tab"
          data-active={tab.id === props.activeId}
          onClick={() => props.onActivate(tab.id)}
          onDoubleClick={() => props.onClose(tab.id)}
        >
          {tab.path}
        </button>
      ))}
      <button type="button" data-testid="page-tab-add" onClick={props.onAdd}>
        +
      </button>
    </nav>
  );
}
