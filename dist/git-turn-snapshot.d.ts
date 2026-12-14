export interface WorkspaceTreeSnapshot {
    topLevel: string;
    gitDir: string;
    cwd: string;
    treeOid: string;
}
export interface TurnSnapshotDiff {
    changed: boolean;
    ref?: string;
    preTreeOid: string;
    postTreeOid: string;
    commitOid?: string;
    changedFiles: string[];
}
export declare function captureWorkspaceTree(cwd: string, signal?: AbortSignal): Promise<WorkspaceTreeSnapshot | null>;
export declare function finalizeTurnSnapshot(pre: WorkspaceTreeSnapshot | null, options: {
    sessionId: string;
    provider: string;
    turnKey: string;
    signal?: AbortSignal;
}): Promise<TurnSnapshotDiff | null>;
