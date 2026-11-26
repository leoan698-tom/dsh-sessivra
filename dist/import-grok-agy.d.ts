import type { ImportQuery, ImportSource } from './import-contract.js';
export interface TranscriptActivity {
    title: string;
    output: string;
}
export interface RichMessage {
    role: 'user' | 'assistant';
    text: string;
    time: string;
    reasoning?: string;
    activities?: TranscriptActivity[];
}
export interface ProtocolSessionSummary {
    sourceId: string;
    title: string;
    cwd: string;
    updated: number;
    parentSourceId?: string;
}
export interface ProtocolImportDriver {
    listSessions?(source: ImportSource, signal: AbortSignal): Promise<ProtocolSessionSummary[] | null>;
    loadSession?(source: ImportSource, sessionId: string, cwd: string, signal: AbortSignal): Promise<RichMessage[] | null>;
}
type Json = Record<string, unknown>;
export declare const importProtocolHooks: {
    override?: ProtocolImportDriver;
};
export declare function listProtocolSessions(source: ImportSource, signal?: AbortSignal): Promise<ProtocolSessionSummary[] | null>;
export declare function loadProtocolTranscript(source: ImportSource, sessionId: string, cwd: string): Promise<RichMessage[] | null>;
export declare function foldAcpUpdates(label: string, updates: Json[]): RichMessage[];
export declare function grokGlobalMemoryPaths(root: string): Promise<string[]>;
export interface GrokDiscoveredSession {
    sourceId: string;
    path: string;
    size: number;
    updated: number;
    title: string;
    cwd: string;
    timestamp: string;
    memoryPaths: string[];
}
export declare function scanGrokFiles(root: string, query: ImportQuery): Promise<{
    sessions: GrokDiscoveredSession[];
    warnings: string[];
}>;
export declare function parseGrokHistory(rawText: string): {
    messages: RichMessage[];
    damaged: number;
};
export interface AgyDiscoveredSession {
    sourceId: string;
    path: string;
    size: number;
    updated: number;
    title: string;
    cwd: string;
    timestamp: string;
    parentSourceId?: string;
}
export declare function scanAgySources(root: string, query: ImportQuery, includeDesktop: boolean): Promise<{
    sessions: AgyDiscoveredSession[];
    warnings: string[];
}>;
export declare function readAgyMessages(sessionId: string, filePath: string, cwd: string): Promise<{
    raw: Buffer;
    messages: RichMessage[];
    damaged: number;
}>;
export declare function parseAgyTranscriptJsonl(text: string): {
    messages: RichMessage[];
    damaged: number;
};
export {};
