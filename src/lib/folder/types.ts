// hx generated 261102 — optional browser-folder contracts.
export type FolderNote = { id: string; title: string; content: string; sourceKey?: string };
export type FolderImport = { title: string; content: string; blockId?: string; sourcePath: string; sourceKey: string };
export type FolderFile = { path: string; content: string };
export type FolderMapping = { blockId: string; path: string; baseLocal: string; baseRemote: string; baseTitle: string; pending?: boolean };
export type FolderManifest = { format: "barthes-folder"; version: 1; folderId: string; userId: string; channelId: string; files: FolderMapping[] };
export type FolderAction = "unchanged" | "export" | "update" | "import" | "conflict" | "missing-local" | "missing-remote" | "adopt";
export type FolderEntry = { path: string; action: FolderAction; local: string | null; remote: FolderNote | null; mapping?: FolderMapping; message: string };
export type FolderSnapshot = { manifest: FolderManifest; manifestText: string | null; files: FolderFile[] };
