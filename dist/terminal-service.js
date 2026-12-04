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
import { terminalAddAllowRuleInput, terminalDecideApprovalInput, terminalDeletePathInput, terminalDeleteProfileInput, terminalDownloadFileInput, terminalListFilesInput, terminalListProfilesInput, terminalMkdirInput, terminalOpenSessionInput, terminalReadFileInput, terminalReadRawInput, terminalReadScreenInput, terminalRemoveAllowRuleInput, terminalResizeInput, terminalRunUserCommandInput, terminalSampleMetricsInput, terminalSessionIdInput, terminalSetControlModeInput, terminalTestConnectionInput, terminalUploadFileInput, terminalUpsertProfileInput, terminalWriteFileInput, terminalWriteInput, } from './terminal-contract.js';
let SessivraTerminalsRemote = (() => {
    let _classSuper = TypertRemoteService;
    let _instanceExtraInitializers = [];
    let _listProfiles_decorators;
    let _upsertProfile_decorators;
    let _deleteProfile_decorators;
    let _testConnection_decorators;
    let _addAllowRule_decorators;
    let _removeAllowRule_decorators;
    let _listSessions_decorators;
    let _openSession_decorators;
    let _readScreen_decorators;
    let _readRawOutput_decorators;
    let _writeInput_decorators;
    let _runUserCommand_decorators;
    let _setControlMode_decorators;
    let _interruptSession_decorators;
    let _resizeSession_decorators;
    let _closeSession_decorators;
    let _decideApproval_decorators;
    let _sampleMetrics_decorators;
    let _listFiles_decorators;
    let _readFile_decorators;
    let _writeFile_decorators;
    let _uploadFile_decorators;
    let _downloadFile_decorators;
    let _mkdirPath_decorators;
    let _deletePath_decorators;
    return class SessivraTerminalsRemote extends _classSuper {
        static {
            const _metadata = typeof Symbol === "function" && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0;
            _listProfiles_decorators = [Remote];
            _upsertProfile_decorators = [Remote];
            _deleteProfile_decorators = [Remote];
            _testConnection_decorators = [Remote];
            _addAllowRule_decorators = [Remote];
            _removeAllowRule_decorators = [Remote];
            _listSessions_decorators = [Remote];
            _openSession_decorators = [Remote];
            _readScreen_decorators = [Remote];
            _readRawOutput_decorators = [Remote];
            _writeInput_decorators = [Remote];
            _runUserCommand_decorators = [Remote];
            _setControlMode_decorators = [Remote];
            _interruptSession_decorators = [Remote];
            _resizeSession_decorators = [Remote];
            _closeSession_decorators = [Remote];
            _decideApproval_decorators = [Remote];
            _sampleMetrics_decorators = [Remote];
            _listFiles_decorators = [Remote];
            _readFile_decorators = [Remote];
            _writeFile_decorators = [Remote];
            _uploadFile_decorators = [Remote];
            _downloadFile_decorators = [Remote];
            _mkdirPath_decorators = [Remote];
            _deletePath_decorators = [Remote];
            __esDecorate(this, null, _listProfiles_decorators, { kind: "method", name: "listProfiles", static: false, private: false, access: { has: obj => "listProfiles" in obj, get: obj => obj.listProfiles }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _upsertProfile_decorators, { kind: "method", name: "upsertProfile", static: false, private: false, access: { has: obj => "upsertProfile" in obj, get: obj => obj.upsertProfile }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _deleteProfile_decorators, { kind: "method", name: "deleteProfile", static: false, private: false, access: { has: obj => "deleteProfile" in obj, get: obj => obj.deleteProfile }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _testConnection_decorators, { kind: "method", name: "testConnection", static: false, private: false, access: { has: obj => "testConnection" in obj, get: obj => obj.testConnection }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _addAllowRule_decorators, { kind: "method", name: "addAllowRule", static: false, private: false, access: { has: obj => "addAllowRule" in obj, get: obj => obj.addAllowRule }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _removeAllowRule_decorators, { kind: "method", name: "removeAllowRule", static: false, private: false, access: { has: obj => "removeAllowRule" in obj, get: obj => obj.removeAllowRule }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _listSessions_decorators, { kind: "method", name: "listSessions", static: false, private: false, access: { has: obj => "listSessions" in obj, get: obj => obj.listSessions }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _openSession_decorators, { kind: "method", name: "openSession", static: false, private: false, access: { has: obj => "openSession" in obj, get: obj => obj.openSession }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _readScreen_decorators, { kind: "method", name: "readScreen", static: false, private: false, access: { has: obj => "readScreen" in obj, get: obj => obj.readScreen }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _readRawOutput_decorators, { kind: "method", name: "readRawOutput", static: false, private: false, access: { has: obj => "readRawOutput" in obj, get: obj => obj.readRawOutput }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _writeInput_decorators, { kind: "method", name: "writeInput", static: false, private: false, access: { has: obj => "writeInput" in obj, get: obj => obj.writeInput }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _runUserCommand_decorators, { kind: "method", name: "runUserCommand", static: false, private: false, access: { has: obj => "runUserCommand" in obj, get: obj => obj.runUserCommand }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _setControlMode_decorators, { kind: "method", name: "setControlMode", static: false, private: false, access: { has: obj => "setControlMode" in obj, get: obj => obj.setControlMode }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _interruptSession_decorators, { kind: "method", name: "interruptSession", static: false, private: false, access: { has: obj => "interruptSession" in obj, get: obj => obj.interruptSession }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _resizeSession_decorators, { kind: "method", name: "resizeSession", static: false, private: false, access: { has: obj => "resizeSession" in obj, get: obj => obj.resizeSession }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _closeSession_decorators, { kind: "method", name: "closeSession", static: false, private: false, access: { has: obj => "closeSession" in obj, get: obj => obj.closeSession }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _decideApproval_decorators, { kind: "method", name: "decideApproval", static: false, private: false, access: { has: obj => "decideApproval" in obj, get: obj => obj.decideApproval }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _sampleMetrics_decorators, { kind: "method", name: "sampleMetrics", static: false, private: false, access: { has: obj => "sampleMetrics" in obj, get: obj => obj.sampleMetrics }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _listFiles_decorators, { kind: "method", name: "listFiles", static: false, private: false, access: { has: obj => "listFiles" in obj, get: obj => obj.listFiles }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _readFile_decorators, { kind: "method", name: "readFile", static: false, private: false, access: { has: obj => "readFile" in obj, get: obj => obj.readFile }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _writeFile_decorators, { kind: "method", name: "writeFile", static: false, private: false, access: { has: obj => "writeFile" in obj, get: obj => obj.writeFile }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _uploadFile_decorators, { kind: "method", name: "uploadFile", static: false, private: false, access: { has: obj => "uploadFile" in obj, get: obj => obj.uploadFile }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _downloadFile_decorators, { kind: "method", name: "downloadFile", static: false, private: false, access: { has: obj => "downloadFile" in obj, get: obj => obj.downloadFile }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _mkdirPath_decorators, { kind: "method", name: "mkdirPath", static: false, private: false, access: { has: obj => "mkdirPath" in obj, get: obj => obj.mkdirPath }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _deletePath_decorators, { kind: "method", name: "deletePath", static: false, private: false, access: { has: obj => "deletePath" in obj, get: obj => obj.deletePath }, metadata: _metadata }, null, _instanceExtraInitializers);
            if (_metadata) Object.defineProperty(this, Symbol.metadata, { enumerable: true, configurable: true, writable: true, value: _metadata });
        }
        manager = __runInitializers(this, _instanceExtraInitializers);
        constructor(ctx, manager) {
            super(ctx, 'sessivraTerminals');
            this.manager = manager;
        }
        owner() {
            if (this.ctx.invocation?.peer.principal.kind !== 'owner') {
                throw new Error('TERMINAL_OWNER_REQUIRED');
            }
        }
        async listProfiles(raw = {}) {
            this.owner();
            const input = terminalListProfilesInput.parse(raw ?? {});
            return { profiles: await this.manager.listProfiles(Boolean(input.refreshBuiltins)) };
        }
        async upsertProfile(raw) {
            this.owner();
            const input = terminalUpsertProfileInput.parse(raw);
            return { profile: await this.manager.upsertProfile(input) };
        }
        async deleteProfile(raw) {
            this.owner();
            const input = terminalDeleteProfileInput.parse(raw);
            return { deleted: await this.manager.deleteProfile(input.profileId) };
        }
        async testConnection(raw) {
            this.owner();
            const input = terminalTestConnectionInput.parse(raw);
            if (input.draft) {
                return this.manager.testDraftConnection(input.draft);
            }
            if (!input.profileId) {
                throw new Error('TERMINAL_TEST_TARGET_REQUIRED');
            }
            return this.manager.testConnection(input.profileId);
        }
        async addAllowRule(raw) {
            this.owner();
            const input = terminalAddAllowRuleInput.parse(raw);
            return { profile: await this.manager.addAllowRule(input.profileId, input.pattern, input.match, input.note) };
        }
        async removeAllowRule(raw) {
            this.owner();
            const input = terminalRemoveAllowRuleInput.parse(raw);
            return { profile: await this.manager.removeAllowRule(input.profileId, input.ruleId) };
        }
        listSessions() {
            this.owner();
            const state = this.manager.listSessions();
            return { ...state, controlModes: ['shared', 'agent-busy', 'user-locked'] };
        }
        async openSession(raw) {
            this.owner();
            const input = terminalOpenSessionInput.parse(raw);
            return { session: await this.manager.openSession(input) };
        }
        readScreen(raw) {
            this.owner();
            const input = terminalReadScreenInput.parse(raw);
            return this.manager.readScreen(input.termSessionId, input.afterRevision, input.maxLines);
        }
        readRawOutput(raw) {
            this.owner();
            const input = terminalReadRawInput.parse(raw);
            return this.manager.readRawOutput(input.termSessionId, input.afterSeq);
        }
        async writeInput(raw) {
            this.owner();
            const input = terminalWriteInput.parse(raw);
            const { screen, raw: rawSlice } = await this.manager.writeUserInputAndRead(input.termSessionId, input.data, input.afterSeq);
            return { ok: true, screen, raw: rawSlice };
        }
        async runUserCommand(raw) {
            this.owner();
            const input = terminalRunUserCommandInput.parse(raw);
            const { screen, raw: rawSlice } = await this.manager.runUserCommandAndRead(input.termSessionId, input.command, input.afterSeq);
            return { ok: true, screen, raw: rawSlice };
        }
        setControlMode(raw) {
            this.owner();
            const input = terminalSetControlModeInput.parse(raw);
            return { session: this.manager.setControlMode(input.termSessionId, input.mode) };
        }
        async interruptSession(raw) {
            this.owner();
            const input = terminalSessionIdInput.parse(raw);
            return { session: await this.manager.interruptSession(input.termSessionId) };
        }
        resizeSession(raw) {
            this.owner();
            const input = terminalResizeInput.parse(raw);
            this.manager.resizeSession(input.termSessionId, input.cols, input.rows);
            return { ok: true };
        }
        async closeSession(raw) {
            this.owner();
            const input = terminalSessionIdInput.parse(raw);
            return { closed: await this.manager.closeSession(input.termSessionId) };
        }
        async decideApproval(raw) {
            this.owner();
            const input = terminalDecideApprovalInput.parse(raw);
            return this.manager.decideApproval(input);
        }
        async sampleMetrics(raw) {
            this.owner();
            const input = terminalSampleMetricsInput.parse(raw);
            return this.manager.sampleMetrics(input.termSessionId);
        }
        async listFiles(raw) {
            this.owner();
            const input = terminalListFilesInput.parse(raw);
            return this.manager.listFiles(input.termSessionId, input.path);
        }
        async readFile(raw) {
            this.owner();
            const input = terminalReadFileInput.parse(raw);
            return this.manager.readFile(input.termSessionId, input.path, input.maxBytes);
        }
        async writeFile(raw) {
            this.owner();
            const input = terminalWriteFileInput.parse(raw);
            return this.manager.writeFile(input.termSessionId, input.path, input.content);
        }
        async uploadFile(raw) {
            this.owner();
            const input = terminalUploadFileInput.parse(raw);
            return this.manager.uploadFile(input.termSessionId, input.dirPath, input.fileName, input.dataBase64);
        }
        async downloadFile(raw) {
            this.owner();
            const input = terminalDownloadFileInput.parse(raw);
            return this.manager.downloadFile(input.termSessionId, input.path, input.maxBytes);
        }
        async mkdirPath(raw) {
            this.owner();
            const input = terminalMkdirInput.parse(raw);
            return this.manager.mkdirPath(input.termSessionId, input.dirPath, input.name);
        }
        async deletePath(raw) {
            this.owner();
            const input = terminalDeletePathInput.parse(raw);
            return this.manager.deletePath(input.termSessionId, input.path);
        }
    };
})();
export { SessivraTerminalsRemote };
