var __runInitializers = (this && this.__runInitializers) || function (thisArg, initializers, value) {
    var useValue = arguments.length > 2;
    for (var i = 0; i < initializers.length; i++) {
        value = useValue ? initializers[i].call(thisArg, value) : initializers[i].call(thisArg);
    }
    return useValue ? value : void 0;
};
var __esDecorate = (this && this.__esDecorate) || function (ctor, descriptorIn, decorators, contextIn, initializers, extraInitializers) {
    function accept(f) { if (f !== void 0 && typeof f !== "function") throw new TypeError("Function expected"); return f; }
    var kind = contextIn.kind, key = kind === "getter" ? "get" : kind === "setter" ? "set" : "value";
    var target = !descriptorIn && ctor ? contextIn["static"] ? ctor : ctor.prototype : null;
    var descriptor = descriptorIn || (target ? Object.getOwnPropertyDescriptor(target, contextIn.name) : {});
    var _, done = false;
    for (var i = decorators.length - 1; i >= 0; i--) {
        var context = {};
        for (var p in contextIn) context[p] = p === "access" ? {} : contextIn[p];
        for (var p in contextIn.access) context.access[p] = contextIn.access[p];
        context.addInitializer = function (f) { if (done) throw new TypeError("Cannot add initializers after decoration has completed"); extraInitializers.push(accept(f || null)); };
        var result = (0, decorators[i])(kind === "accessor" ? { get: descriptor.get, set: descriptor.set } : descriptor[key], context);
        if (kind === "accessor") {
            if (result === void 0) continue;
            if (result === null || typeof result !== "object") throw new TypeError("Object expected");
            if (_ = accept(result.get)) descriptor.get = _;
            if (_ = accept(result.set)) descriptor.set = _;
            if (_ = accept(result.init)) initializers.unshift(_);
        }
        else if (_ = accept(result)) {
            if (kind === "field") initializers.unshift(_);
            else descriptor[key] = _;
        }
    }
    if (target) Object.defineProperty(target, contextIn.name, descriptor);
    done = true;
};
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { workspace } from './core.js';
import { docAddCommentInput, docAddSuggestionInput, docBoardPatchInput, docCreateInput, docDecideSuggestionInput, docDeleteCommentInput, docImportWorkspaceInput, docListQuery, docListWorkspaceFilesInput, docManageTabInput, docReplyCommentInput, docRestoreVersionInput, docSaveWorkspaceInput, docSetCommentStatusInput, docSheetPatchInput, docUpdateInput, } from './doc-contract.js';
let SessivraDocsRemote = (() => {
    let _classSuper = TypertRemoteService;
    let _instanceExtraInitializers = [];
    let _list_decorators;
    let _get_decorators;
    let _create_decorators;
    let _update_decorators;
    let _patchSheet_decorators;
    let _patchBoard_decorators;
    let _deleteDoc_decorators;
    let _manageTab_decorators;
    let _addSuggestion_decorators;
    let _decideSuggestion_decorators;
    let _restoreVersion_decorators;
    let _addComment_decorators;
    let _replyComment_decorators;
    let _setCommentStatus_decorators;
    let _deleteComment_decorators;
    let _listWorkspaceFiles_decorators;
    let _importWorkspaceFile_decorators;
    let _saveWorkspaceFile_decorators;
    return class SessivraDocsRemote extends _classSuper {
        static {
            const _metadata = typeof Symbol === "function" && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0;
            _list_decorators = [Remote];
            _get_decorators = [Remote];
            _create_decorators = [Remote];
            _update_decorators = [Remote];
            _patchSheet_decorators = [Remote];
            _patchBoard_decorators = [Remote];
            _deleteDoc_decorators = [Remote];
            _manageTab_decorators = [Remote];
            _addSuggestion_decorators = [Remote];
            _decideSuggestion_decorators = [Remote];
            _restoreVersion_decorators = [Remote];
            _addComment_decorators = [Remote];
            _replyComment_decorators = [Remote];
            _setCommentStatus_decorators = [Remote];
            _deleteComment_decorators = [Remote];
            _listWorkspaceFiles_decorators = [Remote];
            _importWorkspaceFile_decorators = [Remote];
            _saveWorkspaceFile_decorators = [Remote];
            __esDecorate(this, null, _list_decorators, { kind: "method", name: "list", static: false, private: false, access: { has: obj => "list" in obj, get: obj => obj.list }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _get_decorators, { kind: "method", name: "get", static: false, private: false, access: { has: obj => "get" in obj, get: obj => obj.get }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _create_decorators, { kind: "method", name: "create", static: false, private: false, access: { has: obj => "create" in obj, get: obj => obj.create }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _update_decorators, { kind: "method", name: "update", static: false, private: false, access: { has: obj => "update" in obj, get: obj => obj.update }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _patchSheet_decorators, { kind: "method", name: "patchSheet", static: false, private: false, access: { has: obj => "patchSheet" in obj, get: obj => obj.patchSheet }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _patchBoard_decorators, { kind: "method", name: "patchBoard", static: false, private: false, access: { has: obj => "patchBoard" in obj, get: obj => obj.patchBoard }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _deleteDoc_decorators, { kind: "method", name: "deleteDoc", static: false, private: false, access: { has: obj => "deleteDoc" in obj, get: obj => obj.deleteDoc }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _manageTab_decorators, { kind: "method", name: "manageTab", static: false, private: false, access: { has: obj => "manageTab" in obj, get: obj => obj.manageTab }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _addSuggestion_decorators, { kind: "method", name: "addSuggestion", static: false, private: false, access: { has: obj => "addSuggestion" in obj, get: obj => obj.addSuggestion }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _decideSuggestion_decorators, { kind: "method", name: "decideSuggestion", static: false, private: false, access: { has: obj => "decideSuggestion" in obj, get: obj => obj.decideSuggestion }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _restoreVersion_decorators, { kind: "method", name: "restoreVersion", static: false, private: false, access: { has: obj => "restoreVersion" in obj, get: obj => obj.restoreVersion }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _addComment_decorators, { kind: "method", name: "addComment", static: false, private: false, access: { has: obj => "addComment" in obj, get: obj => obj.addComment }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _replyComment_decorators, { kind: "method", name: "replyComment", static: false, private: false, access: { has: obj => "replyComment" in obj, get: obj => obj.replyComment }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _setCommentStatus_decorators, { kind: "method", name: "setCommentStatus", static: false, private: false, access: { has: obj => "setCommentStatus" in obj, get: obj => obj.setCommentStatus }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _deleteComment_decorators, { kind: "method", name: "deleteComment", static: false, private: false, access: { has: obj => "deleteComment" in obj, get: obj => obj.deleteComment }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _listWorkspaceFiles_decorators, { kind: "method", name: "listWorkspaceFiles", static: false, private: false, access: { has: obj => "listWorkspaceFiles" in obj, get: obj => obj.listWorkspaceFiles }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _importWorkspaceFile_decorators, { kind: "method", name: "importWorkspaceFile", static: false, private: false, access: { has: obj => "importWorkspaceFile" in obj, get: obj => obj.importWorkspaceFile }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _saveWorkspaceFile_decorators, { kind: "method", name: "saveWorkspaceFile", static: false, private: false, access: { has: obj => "saveWorkspaceFile" in obj, get: obj => obj.saveWorkspaceFile }, metadata: _metadata }, null, _instanceExtraInitializers);
            if (_metadata) Object.defineProperty(this, Symbol.metadata, { enumerable: true, configurable: true, writable: true, value: _metadata });
        }
        docs = __runInitializers(this, _instanceExtraInitializers);
        constructor(ctx, docs) {
            super(ctx, 'sessivraDocs');
            this.docs = docs;
        }
        owner() {
            if (this.ctx.invocation?.peer.principal.kind !== 'owner')
                throw new Error('DOC_OWNER_REQUIRED');
        }
        async resolveWorkspace(sessionId) {
            const live = this.ctx.agents.list().find(agent => agent.id === sessionId);
            if (live)
                return workspace(live.session.header.cwd);
            const controller = this.ctx.get('sessionController');
            if (controller?.inspect) {
                const inspected = await controller.inspect(sessionId).catch(() => null);
                if (inspected)
                    return workspace(inspected.meta.cwd);
            }
            const persistence = this.ctx.get('sessionPersistence');
            if (persistence) {
                const info = await persistence.stat(sessionId).catch(() => null);
                if (info)
                    return workspace(info.header.cwd);
            }
            return null;
        }
        list(raw = {}) {
            this.owner();
            const query = docListQuery.parse(raw ?? {});
            return { docs: this.docs.list(query) };
        }
        get(docId) {
            this.owner();
            return this.docs.get(docId);
        }
        async create(raw) {
            this.owner();
            const input = docCreateInput.parse(raw);
            const cwd = await this.resolveWorkspace(input.sessionId);
            return this.docs.create({
                sessionId: input.sessionId,
                workspace: cwd,
                title: input.title,
                kind: input.kind,
                content: input.content,
                tabs: input.tabs,
                author: 'user',
            });
        }
        update(raw) {
            this.owner();
            const input = docUpdateInput.parse(raw);
            return this.docs.update({
                docId: input.docId,
                expectedRevision: input.expectedRevision,
                author: 'user',
                tabId: input.tabId,
                title: input.title,
                content: input.content,
                summary: input.summary,
                rowRemap: input.rowRemap,
            });
        }
        patchSheet(raw) {
            this.owner();
            const input = docSheetPatchInput.parse(raw);
            return this.docs.patchSheet({
                docId: input.docId,
                expectedRevision: input.expectedRevision,
                author: 'user',
                tabId: input.tabId,
                title: input.title,
                summary: input.summary,
                patch: {
                    upsertColumns: input.upsertColumns,
                    deleteColumnIds: input.deleteColumnIds,
                    setCells: input.setCells,
                    appendRows: input.appendRows,
                    deleteRowIndices: input.deleteRowIndices,
                },
            });
        }
        patchBoard(raw) {
            this.owner();
            const input = docBoardPatchInput.parse(raw);
            return this.docs.patchBoard({
                docId: input.docId,
                expectedRevision: input.expectedRevision,
                author: 'user',
                tabId: input.tabId,
                title: input.title,
                summary: input.summary,
                patch: {
                    upsertNodes: input.upsertNodes,
                    removeNodeIds: input.removeNodeIds,
                    upsertEdges: input.upsertEdges,
                    removeEdgeIds: input.removeEdgeIds,
                    autoLayout: input.autoLayout,
                },
            });
        }
        deleteDoc(docId) {
            this.owner();
            return this.docs.remove(docId);
        }
        manageTab(raw) {
            this.owner();
            const input = docManageTabInput.parse(raw);
            return this.docs.manageTab({ ...input, author: 'user' });
        }
        addSuggestion(raw) {
            this.owner();
            const input = docAddSuggestionInput.parse(raw);
            return this.docs.addSuggestion({
                docId: input.docId,
                author: 'user',
                tabId: input.tabId,
                cellRef: input.cellRef,
                oldText: input.oldText,
                newText: input.newText,
                occurrence: input.occurrence,
                reason: input.reason,
            });
        }
        decideSuggestion(raw) {
            this.owner();
            const input = docDecideSuggestionInput.parse(raw);
            return this.docs.decideSuggestion({
                docId: input.docId,
                suggestionId: input.suggestionId,
                author: 'user',
                decision: input.decision,
            });
        }
        restoreVersion(raw) {
            this.owner();
            const input = docRestoreVersionInput.parse(raw);
            return this.docs.restoreVersion({
                docId: input.docId,
                revision: input.revision,
                author: 'user',
            });
        }
        addComment(raw) {
            this.owner();
            const input = docAddCommentInput.parse(raw);
            return this.docs.addComment({
                docId: input.docId,
                author: 'user',
                tabId: input.tabId,
                quote: input.quote,
                occurrence: input.occurrence,
                anchor: input.anchor,
                body: input.body,
                sendToAi: input.sendToAi,
            });
        }
        replyComment(raw) {
            this.owner();
            const input = docReplyCommentInput.parse(raw);
            return this.docs.replyComment({
                docId: input.docId,
                commentId: input.commentId,
                author: 'user',
                body: input.body,
                sendToAi: input.sendToAi,
            });
        }
        setCommentStatus(raw) {
            this.owner();
            const input = docSetCommentStatusInput.parse(raw);
            return this.docs.setCommentStatus({
                docId: input.docId,
                commentId: input.commentId,
                author: 'user',
                status: input.status,
            });
        }
        deleteComment(raw) {
            this.owner();
            const input = docDeleteCommentInput.parse(raw);
            return this.docs.deleteComment(input);
        }
        async listWorkspaceFiles(raw) {
            this.owner();
            const input = docListWorkspaceFilesInput.parse(raw);
            const cwd = await this.resolveWorkspace(input.sessionId);
            return { workspace: cwd, files: await this.docs.listWorkspaceMarkdown(cwd) };
        }
        async importWorkspaceFile(raw) {
            this.owner();
            const input = docImportWorkspaceInput.parse(raw);
            const cwd = await this.resolveWorkspace(input.sessionId);
            return this.docs.importWorkspaceFile({
                sessionId: input.sessionId,
                workspaceDir: cwd,
                relativePath: input.relativePath,
            });
        }
        async saveWorkspaceFile(raw) {
            this.owner();
            const input = docSaveWorkspaceInput.parse(raw);
            const doc = this.docs.get(input.docId);
            const cwd = await this.resolveWorkspace(doc.sessionId);
            return this.docs.saveWorkspaceFile({
                docId: input.docId,
                workspaceDir: cwd,
                relativePath: input.relativePath,
                tabId: input.tabId,
            });
        }
    };
})();
export { SessivraDocsRemote };
