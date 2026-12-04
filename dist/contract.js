import { z } from 'zod';
import { docAddCommentInput, docAddSuggestionInput, docBoardPatchInput, docCreateInput, docDecideSuggestionInput, docDeleteCommentInput, docImportWorkspaceInput, docListQuery, docListWorkspaceFilesInput, docManageTabInput, docReplyCommentInput, docRestoreVersionInput, docSaveWorkspaceInput, docSetCommentStatusInput, docSheetPatchInput, docUpdateInput, } from './doc-contract.js';
import { panelCommand, panelQuery } from './panel-contract.js';
import { policyInput } from './validation.js';
import { importBrowse, importedId, importFileChoice, importQuery, importSelection, importToken } from './import-contract.js';
import { bookmarkedTurn, bookmarkedTurnNumbers, legacyBookmarkQuote, messageLocation, messageOrigin } from './message-history.js';
import { memoryEdit, memoryEntryEdit, memorySessionId, memoryStateChange, memoryTurns } from './session-memory-contract.js';
import { terminalAddAllowRuleInput, terminalDecideApprovalInput, terminalDeletePathInput, terminalDeleteProfileInput, terminalDownloadFileInput, terminalListFilesInput, terminalListProfilesInput, terminalMkdirInput, terminalOpenSessionInput, terminalReadFileInput, terminalReadRawInput, terminalReadScreenInput, terminalRemoveAllowRuleInput, terminalResizeInput, terminalRunUserCommandInput, terminalSampleMetricsInput, terminalSessionIdInput, terminalSetControlModeInput, terminalTestConnectionInput, terminalUploadFileInput, terminalUpsertProfileInput, terminalWriteFileInput, terminalWriteInput, } from './terminal-contract.js';
const cliPreferenceInput = z.object({
    provider: z.enum(['claude', 'codex', 'grok', 'agy']),
    enabled: z.boolean().optional(),
    executable: z.string().max(500).optional(),
    dispatchApproval: z.enum(['ask', 'direct']).optional(),
    timeoutSeconds: z.number().int().min(1).max(1800).optional(),
}).strict();
const cliSessionSettingsPatch = z.object({
    subModel: z.string().max(160).nullable().optional(),
    mode: z.string().max(60).nullable().optional(),
    effort: z.string().max(40).nullable().optional(),
}).strict();
const cliProviderEnum = z.enum(['claude', 'codex', 'grok', 'agy']);
const cliRoutingPolicyPatch = z.object({
    maxConcurrentPerCli: z.number().int().min(1).max(16).optional(),
    fallbackOrder: z.array(cliProviderEnum).min(1).max(4).optional(),
    taskRoutes: z.partialRecord(z.enum(['coding', 'review', 'research', 'frontend', 'general']), cliProviderEnum).optional(),
}).strict();
// Keep legacy wire IDs stable across the package rename. Host and browser share
// the new package identity; existing messages, tool names and storage stay valid.
const codec = (name, schema) => ({ mode: 'strict', typeSymbol: `dsh-session-messenger#${name}`, create: () => schema });
const parameter = (name, schema) => ({ name, wire: name, source: 'json', codec: codec(name, schema) });
const endpoints = [
    { method: 'view', parameters: [] },
    { method: 'selectedFor', parameters: [parameter('sourceId', z.string())] },
    { method: 'selectRecipient', parameters: [parameter('sourceId', z.string()), parameter('targetId', z.string()), parameter('label', z.string().min(1).max(160))] },
    { method: 'authorizeSelected', parameters: [parameter('sourceId', z.string()), parameter('revision', z.string())] },
    { method: 'revokeSelected', parameters: [parameter('sourceId', z.string()), parameter('revision', z.string())] },
    { method: 'clearSelected', parameters: [parameter('sourceId', z.string())] },
    { method: 'setDeliveryMode', parameters: [parameter('sourceId', z.string()), parameter('revision', z.string()), parameter('mode', z.enum(['queue', 'insert']))] },
    { method: 'sendOperator', parameters: [parameter('sourceId', z.string()), parameter('input', z.object({ target: z.string(), text: z.string().min(1).max(8000), id: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/).optional(), ttl: z.number().int().positive().optional() }).strict())] },
    { method: 'conversation', parameters: [parameter('sourceId', z.string()), parameter('targetId', z.string())] },
    { method: 'policy', parameters: [parameter('id', z.string()), parameter('input', policyInput)] },
    { method: 'sessionPolicyView', parameters: [parameter('id', z.string().min(1).max(256))] },
    { method: 'approveHeld', parameters: [parameter('id', z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/))] },
    { method: 'rejectHeld', parameters: [parameter('id', z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/))] },
    { method: 'release', parameters: [parameter('id', z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/))] },
    { method: 'backup', parameters: [parameter('includeText', z.boolean())] },
    { method: 'clear', parameters: [parameter('confirmation', z.literal('DELETE MESSENGER DATA'))] },
];
export const descriptors = [
    ...[
        { method: 'list', parameters: [parameter('query', docListQuery)] },
        { method: 'get', parameters: [parameter('docId', z.string().min(1).max(160))] },
        { method: 'create', parameters: [parameter('input', docCreateInput)] },
        { method: 'update', parameters: [parameter('input', docUpdateInput)] },
        { method: 'patchSheet', parameters: [parameter('input', docSheetPatchInput)] },
        { method: 'patchBoard', parameters: [parameter('input', docBoardPatchInput)] },
        { method: 'deleteDoc', parameters: [parameter('docId', z.string().min(1).max(160))] },
        { method: 'manageTab', parameters: [parameter('input', docManageTabInput)] },
        { method: 'addSuggestion', parameters: [parameter('input', docAddSuggestionInput)] },
        { method: 'decideSuggestion', parameters: [parameter('input', docDecideSuggestionInput)] },
        { method: 'restoreVersion', parameters: [parameter('input', docRestoreVersionInput)] },
        { method: 'addComment', parameters: [parameter('input', docAddCommentInput)] },
        { method: 'replyComment', parameters: [parameter('input', docReplyCommentInput)] },
        { method: 'setCommentStatus', parameters: [parameter('input', docSetCommentStatusInput)] },
        { method: 'deleteComment', parameters: [parameter('input', docDeleteCommentInput)] },
        { method: 'listWorkspaceFiles', parameters: [parameter('input', docListWorkspaceFilesInput)] },
        { method: 'importWorkspaceFile', parameters: [parameter('input', docImportWorkspaceInput)] },
        { method: 'saveWorkspaceFile', parameters: [parameter('input', docSaveWorkspaceInput)] },
    ].map(e => ({ ...e, id: `dsh-plugin-sessivra#sessivraDocs/${e.method}`, service: 'sessivraDocs', namespace: 'sessivraDocs', invocation: { kind: 'direct' }, result: codec('doc-result', z.json()) })),
    ...[
        { method: 'preview', parameters: [parameter('query', importQuery)] },
        { method: 'browse', parameters: [parameter('browse', importBrowse)] },
        { method: 'pickFile', parameters: [parameter('query', importFileChoice)] },
        { method: 'commit', parameters: [parameter('token', importToken), parameter('keys', importSelection)] },
        { method: 'commitCatalog', parameters: [parameter('token', importToken), parameter('keys', importSelection), parameter('includeGlobalMemory', z.boolean())] },
        { method: 'startCatalogImport', parameters: [parameter('token', importToken), parameter('keys', importSelection), parameter('includeGlobalMemory', z.boolean())] },
        { method: 'catalogImportStatus', parameters: [parameter('id', importToken)] },
        { method: 'syncSession', parameters: [parameter('id', importedId)] },
        { method: 'archive', parameters: [parameter('id', importedId)] },
        { method: 'chunk', parameters: [parameter('id', importedId), parameter('offset', z.number().int().min(0).max(5000))] },
    ].map(e => ({ ...e, id: `dsh-plugin-sessivra#sessivraImport/${e.method}`, service: 'sessivraImport', namespace: 'sessivraImport', invocation: { kind: 'direct' }, result: codec('import-result', z.json()) })),
    ...[
        { method: 'list', parameters: [parameter('query', panelQuery)] },
        { method: 'cliStatus', parameters: [] },
        { method: 'refreshCliStatus', parameters: [] },
        { method: 'cliChatProviders', parameters: [] },
        { method: 'cliChatStatuses', parameters: [] },
        { method: 'cliDetails', parameters: [] },
        { method: 'configureCli', parameters: [parameter('input', cliPreferenceInput)] },
        { method: 'enableInstalledClis', parameters: [] },
        { method: 'cliRoutingView', parameters: [] },
        { method: 'setCliRoutingPolicy', parameters: [parameter('input', cliRoutingPolicyPatch)] },
        { method: 'cliSessionConfig', parameters: [parameter('sessionId', z.string().min(1).max(256))] },
        { method: 'setCliSessionConfig', parameters: [parameter('sessionId', z.string().min(1).max(256)), parameter('settings', cliSessionSettingsPatch)] },
        { method: 'cliLogin', parameters: [parameter('provider', z.enum(['claude', 'codex', 'grok', 'agy']))] },
        { method: 'participants', parameters: [] },
        { method: 'operation', parameters: [parameter('id', z.string().uuid())] },
        { method: 'detail', parameters: [parameter('id', z.string().max(160))] },
        { method: 'preview', parameters: [parameter('id', z.string().max(160)), parameter('index', z.number().int().min(0).max(63))] },
        { method: 'command', parameters: [parameter('command', panelCommand)] },
        { method: 'searchHistory', parameters: [parameter('query', z.string().trim().min(1).max(250))] },
        { method: 'locateMessage', parameters: [parameter('location', messageLocation), parameter('expectedId', z.string().max(256))] },
        { method: 'bookmarkedTurns', parameters: [parameter('sessionId', z.string().min(1).max(256)), parameter('turns', bookmarkedTurnNumbers)] },
        { method: 'bookmarkReference', parameters: [parameter('origin', messageOrigin), parameter('turn', bookmarkedTurn)] },
        { method: 'locateLegacyBookmark', parameters: [parameter('quote', legacyBookmarkQuote)] },
        { method: 'sessionMemory', parameters: [parameter('sessionId', memorySessionId), parameter('turns', memoryTurns)] },
        { method: 'saveSessionMemory', parameters: [parameter('sessionId', memorySessionId), parameter('input', memoryEdit)] },
        { method: 'listSessionMemories', parameters: [] },
        { method: 'saveMemoryEntry', parameters: [parameter('sessionId', memorySessionId), parameter('input', memoryEntryEdit)] },
        { method: 'changeMemoryState', parameters: [parameter('sessionId', memorySessionId), parameter('input', memoryStateChange)] },
    ].map(e => ({ ...e, id: 'dsh-plugin-sessivra#sessivraTaskPanel/' + e.method, service: 'sessivraTaskPanel', namespace: 'sessivraTaskPanel', invocation: { kind: 'direct' }, result: codec('panel-result', z.json()) })),
    ...[
        { method: 'listProfiles', parameters: [parameter('input', terminalListProfilesInput)] },
        { method: 'upsertProfile', parameters: [parameter('input', terminalUpsertProfileInput)] },
        { method: 'deleteProfile', parameters: [parameter('input', terminalDeleteProfileInput)] },
        { method: 'testConnection', parameters: [parameter('input', terminalTestConnectionInput)] },
        { method: 'addAllowRule', parameters: [parameter('input', terminalAddAllowRuleInput)] },
        { method: 'removeAllowRule', parameters: [parameter('input', terminalRemoveAllowRuleInput)] },
        { method: 'listSessions', parameters: [] },
        { method: 'openSession', parameters: [parameter('input', terminalOpenSessionInput)] },
        { method: 'readScreen', parameters: [parameter('input', terminalReadScreenInput)] },
        { method: 'readRawOutput', parameters: [parameter('input', terminalReadRawInput)] },
        { method: 'writeInput', parameters: [parameter('input', terminalWriteInput)] },
        { method: 'runUserCommand', parameters: [parameter('input', terminalRunUserCommandInput)] },
        { method: 'setControlMode', parameters: [parameter('input', terminalSetControlModeInput)] },
        { method: 'interruptSession', parameters: [parameter('input', terminalSessionIdInput)] },
        { method: 'resizeSession', parameters: [parameter('input', terminalResizeInput)] },
        { method: 'closeSession', parameters: [parameter('input', terminalSessionIdInput)] },
        { method: 'decideApproval', parameters: [parameter('input', terminalDecideApprovalInput)] },
        { method: 'sampleMetrics', parameters: [parameter('input', terminalSampleMetricsInput)] },
        { method: 'listFiles', parameters: [parameter('input', terminalListFilesInput)] },
        { method: 'readFile', parameters: [parameter('input', terminalReadFileInput)] },
        { method: 'writeFile', parameters: [parameter('input', terminalWriteFileInput)] },
        { method: 'uploadFile', parameters: [parameter('input', terminalUploadFileInput)] },
        { method: 'downloadFile', parameters: [parameter('input', terminalDownloadFileInput)] },
        { method: 'mkdirPath', parameters: [parameter('input', terminalMkdirInput)] },
        { method: 'deletePath', parameters: [parameter('input', terminalDeletePathInput)] },
    ].map(e => ({ ...e, id: `dsh-plugin-sessivra#sessivraTerminals/${e.method}`, service: 'sessivraTerminals', namespace: 'sessivraTerminals', invocation: { kind: 'direct' }, result: codec('terminal-result', z.json()) })),
    ...endpoints.map(e => ({ ...e, id: `dsh-session-messenger#sessionMessenger/${e.method}`, service: 'sessionMessenger', namespace: 'sessionMessenger', invocation: { kind: 'direct' }, result: codec('result', z.json()) })),
    { method: 'tree', parameters: [], id: 'dsh-session-messenger#sessionCollaboration/tree', service: 'sessionCollaboration', namespace: 'sessionCollaboration', invocation: { kind: 'direct' }, result: codec('tree-result', z.json()) },
    { method: 'candidates', parameters: [parameter('sourceId', z.string()), parameter('query', z.string().max(256))], id: 'dsh-session-messenger#sessionCollaboration/candidates', service: 'sessionCollaboration', namespace: 'sessionCollaboration', invocation: { kind: 'direct' }, result: codec('candidate-result', z.json()) },
];
export const remoteContribution = { package: 'dsh-plugin-sessivra', descriptors };
export const hostContribution = { package: 'dsh-plugin-sessivra', face: 'host', schemas: [], model: { services: [], events: [], objects: [] }, invocations: descriptors };
