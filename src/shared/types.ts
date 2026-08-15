export type DocReason =
  | { type: "main"; sourceRel: string }
  | { type: "wiki-hop"; fromRel: string; toRel: string }
  | { type: "user" };

export type DocCard = { relPath: string; reasons: DocReason[]; backlinks: string[] };

export type SharedSettings = {
  frontend: {
    githubUrl: string;
    startCommand: string;
    origin: string;
    ignore: string[];
    createExt: string[];
    rejectExt: string[];
  };
};

export type LocalSettings = {
  frontendPath: string;
  githubToken: string | null;
  rejectedMains: string[];
  ui: Record<string, unknown>;
};
