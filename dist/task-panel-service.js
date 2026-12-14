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
import { taskFiles } from './task-files.js';
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { open, realpath, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { MessageHistory, bookmarkedTurn, bookmarkedTurnNumbers, legacyBookmarkQuote, messageLocation, messageOrigin, readBookmarkedTurns, readBookmarkReference, readMessageOrigin } from './message-history.js';
import { workspace } from './core.js';
import { taskIdFor } from './tasks.js';
import { panelCommand, panelQuery } from './panel-contract.js';
import { isRepositoryAgent, managedBySuperagent, requireSessivraSession } from './session-ownership.js';
import { memoryEdit, memoryEntryEdit, memoryProposalDecision, memorySessionId, memoryStateChange, memoryTurns } from './session-memory-contract.js';
import { z } from 'zod';
const cliSessionIdSchema = z.string().trim().min(1).max(256);
const cliSettingsPatchSchema = z.object({
    subModel: z.string().max(160).nullable().optional(),
    mode: z.string().max(60).nullable().optional(),
    effort: z.string().max(40).nullable().optional(),
}).strict();
export const labels = {
    queued: '排队',
    dispatched: '待接手',
    running: '执行中',
    'waiting-decision': '待裁决',
    blocked: '受阻',
    pausing: '暂停中',
    paused: '已暂停',
    cancelling: '取消中',
    review: '待验收',
    completed: '已完成',
    cancelled: '已取消',
    failed: '失败',
};
let SessivraPanel = (() => {
    let _classSuper = TypertRemoteService;
    let _instanceExtraInitializers = [];
    let _sessionMemory_decorators;
    let _saveSessionMemory_decorators;
    let _listSessionMemories_decorators;
    let _saveMemoryEntry_decorators;
    let _changeMemoryState_decorators;
    let _listMemoryProposals_decorators;
    let _decideMemoryProposal_decorators;
    let _hubLayoutView_decorators;
    let _setHubTabPinned_decorators;
    let _skillGovernanceView_decorators;
    let _saveSkillPolicy_decorators;
    let _setSkillBudget_decorators;
    let _saveSkillBinding_decorators;
    let _deleteSkillBinding_decorators;
    let _checkSkillUpstream_decorators;
    let _previewSkillUpstreamDiff_decorators;
    let _syncSkillUpstream_decorators;
    let _quarantineSkill_decorators;
    let _restoreQuarantinedSkill_decorators;
    let _compareDuplicateSkills_decorators;
    let _extractSkillRubric_decorators;
    let _divertSkillException_decorators;
    let _skillRubricsForTask_decorators;
    let _sessionSkillReceipts_decorators;
    let _setSessionGateExemption_decorators;
    let _setSessionProposalMute_decorators;
    let _cliStatus_decorators;
    let _refreshCliStatus_decorators;
    let _cliChatProviders_decorators;
    let _cliChatStatuses_decorators;
    let _cliDetails_decorators;
    let _configureCli_decorators;
    let _enableInstalledClis_decorators;
    let _cliRoutingView_decorators;
    let _setCliRoutingPolicy_decorators;
    let _cliSessionConfig_decorators;
    let _setCliSessionConfig_decorators;
    let _cliLogin_decorators;
    let _searchHistory_decorators;
    let _locateMessage_decorators;
    let _bookmarkedTurns_decorators;
    let _bookmarkReference_decorators;
    let _locateLegacyBookmark_decorators;
    let _participants_decorators;
    let _list_decorators;
    let _operation_decorators;
    let _preview_decorators;
    let _detail_decorators;
    let _command_decorators;
    return class SessivraPanel extends _classSuper {
        static {
            const _metadata = typeof Symbol === "function" && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0;
            _sessionMemory_decorators = [Remote];
            _saveSessionMemory_decorators = [Remote];
            _listSessionMemories_decorators = [Remote];
            _saveMemoryEntry_decorators = [Remote];
            _changeMemoryState_decorators = [Remote];
            _listMemoryProposals_decorators = [Remote];
            _decideMemoryProposal_decorators = [Remote];
            _hubLayoutView_decorators = [Remote];
            _setHubTabPinned_decorators = [Remote];
            _skillGovernanceView_decorators = [Remote];
            _saveSkillPolicy_decorators = [Remote];
            _setSkillBudget_decorators = [Remote];
            _saveSkillBinding_decorators = [Remote];
            _deleteSkillBinding_decorators = [Remote];
            _checkSkillUpstream_decorators = [Remote];
            _previewSkillUpstreamDiff_decorators = [Remote];
            _syncSkillUpstream_decorators = [Remote];
            _quarantineSkill_decorators = [Remote];
            _restoreQuarantinedSkill_decorators = [Remote];
            _compareDuplicateSkills_decorators = [Remote];
            _extractSkillRubric_decorators = [Remote];
            _divertSkillException_decorators = [Remote];
            _skillRubricsForTask_decorators = [Remote];
            _sessionSkillReceipts_decorators = [Remote];
            _setSessionGateExemption_decorators = [Remote];
            _setSessionProposalMute_decorators = [Remote];
            _cliStatus_decorators = [Remote];
            _refreshCliStatus_decorators = [Remote];
            _cliChatProviders_decorators = [Remote];
            _cliChatStatuses_decorators = [Remote];
            _cliDetails_decorators = [Remote];
            _configureCli_decorators = [Remote];
            _enableInstalledClis_decorators = [Remote];
            _cliRoutingView_decorators = [Remote];
            _setCliRoutingPolicy_decorators = [Remote];
            _cliSessionConfig_decorators = [Remote];
            _setCliSessionConfig_decorators = [Remote];
            _cliLogin_decorators = [Remote];
            _searchHistory_decorators = [Remote];
            _locateMessage_decorators = [Remote];
            _bookmarkedTurns_decorators = [Remote];
            _bookmarkReference_decorators = [Remote];
            _locateLegacyBookmark_decorators = [Remote];
            _participants_decorators = [Remote];
            _list_decorators = [Remote];
            _operation_decorators = [Remote];
            _preview_decorators = [Remote];
            _detail_decorators = [Remote];
            _command_decorators = [Remote];
            __esDecorate(this, null, _sessionMemory_decorators, { kind: "method", name: "sessionMemory", static: false, private: false, access: { has: obj => "sessionMemory" in obj, get: obj => obj.sessionMemory }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _saveSessionMemory_decorators, { kind: "method", name: "saveSessionMemory", static: false, private: false, access: { has: obj => "saveSessionMemory" in obj, get: obj => obj.saveSessionMemory }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _listSessionMemories_decorators, { kind: "method", name: "listSessionMemories", static: false, private: false, access: { has: obj => "listSessionMemories" in obj, get: obj => obj.listSessionMemories }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _saveMemoryEntry_decorators, { kind: "method", name: "saveMemoryEntry", static: false, private: false, access: { has: obj => "saveMemoryEntry" in obj, get: obj => obj.saveMemoryEntry }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _changeMemoryState_decorators, { kind: "method", name: "changeMemoryState", static: false, private: false, access: { has: obj => "changeMemoryState" in obj, get: obj => obj.changeMemoryState }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _listMemoryProposals_decorators, { kind: "method", name: "listMemoryProposals", static: false, private: false, access: { has: obj => "listMemoryProposals" in obj, get: obj => obj.listMemoryProposals }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _decideMemoryProposal_decorators, { kind: "method", name: "decideMemoryProposal", static: false, private: false, access: { has: obj => "decideMemoryProposal" in obj, get: obj => obj.decideMemoryProposal }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _hubLayoutView_decorators, { kind: "method", name: "hubLayoutView", static: false, private: false, access: { has: obj => "hubLayoutView" in obj, get: obj => obj.hubLayoutView }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _setHubTabPinned_decorators, { kind: "method", name: "setHubTabPinned", static: false, private: false, access: { has: obj => "setHubTabPinned" in obj, get: obj => obj.setHubTabPinned }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _skillGovernanceView_decorators, { kind: "method", name: "skillGovernanceView", static: false, private: false, access: { has: obj => "skillGovernanceView" in obj, get: obj => obj.skillGovernanceView }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _saveSkillPolicy_decorators, { kind: "method", name: "saveSkillPolicy", static: false, private: false, access: { has: obj => "saveSkillPolicy" in obj, get: obj => obj.saveSkillPolicy }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _setSkillBudget_decorators, { kind: "method", name: "setSkillBudget", static: false, private: false, access: { has: obj => "setSkillBudget" in obj, get: obj => obj.setSkillBudget }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _saveSkillBinding_decorators, { kind: "method", name: "saveSkillBinding", static: false, private: false, access: { has: obj => "saveSkillBinding" in obj, get: obj => obj.saveSkillBinding }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _deleteSkillBinding_decorators, { kind: "method", name: "deleteSkillBinding", static: false, private: false, access: { has: obj => "deleteSkillBinding" in obj, get: obj => obj.deleteSkillBinding }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _checkSkillUpstream_decorators, { kind: "method", name: "checkSkillUpstream", static: false, private: false, access: { has: obj => "checkSkillUpstream" in obj, get: obj => obj.checkSkillUpstream }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _previewSkillUpstreamDiff_decorators, { kind: "method", name: "previewSkillUpstreamDiff", static: false, private: false, access: { has: obj => "previewSkillUpstreamDiff" in obj, get: obj => obj.previewSkillUpstreamDiff }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _syncSkillUpstream_decorators, { kind: "method", name: "syncSkillUpstream", static: false, private: false, access: { has: obj => "syncSkillUpstream" in obj, get: obj => obj.syncSkillUpstream }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _quarantineSkill_decorators, { kind: "method", name: "quarantineSkill", static: false, private: false, access: { has: obj => "quarantineSkill" in obj, get: obj => obj.quarantineSkill }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _restoreQuarantinedSkill_decorators, { kind: "method", name: "restoreQuarantinedSkill", static: false, private: false, access: { has: obj => "restoreQuarantinedSkill" in obj, get: obj => obj.restoreQuarantinedSkill }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _compareDuplicateSkills_decorators, { kind: "method", name: "compareDuplicateSkills", static: false, private: false, access: { has: obj => "compareDuplicateSkills" in obj, get: obj => obj.compareDuplicateSkills }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _extractSkillRubric_decorators, { kind: "method", name: "extractSkillRubric", static: false, private: false, access: { has: obj => "extractSkillRubric" in obj, get: obj => obj.extractSkillRubric }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _divertSkillException_decorators, { kind: "method", name: "divertSkillException", static: false, private: false, access: { has: obj => "divertSkillException" in obj, get: obj => obj.divertSkillException }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _skillRubricsForTask_decorators, { kind: "method", name: "skillRubricsForTask", static: false, private: false, access: { has: obj => "skillRubricsForTask" in obj, get: obj => obj.skillRubricsForTask }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _sessionSkillReceipts_decorators, { kind: "method", name: "sessionSkillReceipts", static: false, private: false, access: { has: obj => "sessionSkillReceipts" in obj, get: obj => obj.sessionSkillReceipts }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _setSessionGateExemption_decorators, { kind: "method", name: "setSessionGateExemption", static: false, private: false, access: { has: obj => "setSessionGateExemption" in obj, get: obj => obj.setSessionGateExemption }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _setSessionProposalMute_decorators, { kind: "method", name: "setSessionProposalMute", static: false, private: false, access: { has: obj => "setSessionProposalMute" in obj, get: obj => obj.setSessionProposalMute }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _cliStatus_decorators, { kind: "method", name: "cliStatus", static: false, private: false, access: { has: obj => "cliStatus" in obj, get: obj => obj.cliStatus }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _refreshCliStatus_decorators, { kind: "method", name: "refreshCliStatus", static: false, private: false, access: { has: obj => "refreshCliStatus" in obj, get: obj => obj.refreshCliStatus }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _cliChatProviders_decorators, { kind: "method", name: "cliChatProviders", static: false, private: false, access: { has: obj => "cliChatProviders" in obj, get: obj => obj.cliChatProviders }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _cliChatStatuses_decorators, { kind: "method", name: "cliChatStatuses", static: false, private: false, access: { has: obj => "cliChatStatuses" in obj, get: obj => obj.cliChatStatuses }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _cliDetails_decorators, { kind: "method", name: "cliDetails", static: false, private: false, access: { has: obj => "cliDetails" in obj, get: obj => obj.cliDetails }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _configureCli_decorators, { kind: "method", name: "configureCli", static: false, private: false, access: { has: obj => "configureCli" in obj, get: obj => obj.configureCli }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _enableInstalledClis_decorators, { kind: "method", name: "enableInstalledClis", static: false, private: false, access: { has: obj => "enableInstalledClis" in obj, get: obj => obj.enableInstalledClis }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _cliRoutingView_decorators, { kind: "method", name: "cliRoutingView", static: false, private: false, access: { has: obj => "cliRoutingView" in obj, get: obj => obj.cliRoutingView }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _setCliRoutingPolicy_decorators, { kind: "method", name: "setCliRoutingPolicy", static: false, private: false, access: { has: obj => "setCliRoutingPolicy" in obj, get: obj => obj.setCliRoutingPolicy }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _cliSessionConfig_decorators, { kind: "method", name: "cliSessionConfig", static: false, private: false, access: { has: obj => "cliSessionConfig" in obj, get: obj => obj.cliSessionConfig }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _setCliSessionConfig_decorators, { kind: "method", name: "setCliSessionConfig", static: false, private: false, access: { has: obj => "setCliSessionConfig" in obj, get: obj => obj.setCliSessionConfig }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _cliLogin_decorators, { kind: "method", name: "cliLogin", static: false, private: false, access: { has: obj => "cliLogin" in obj, get: obj => obj.cliLogin }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _searchHistory_decorators, { kind: "method", name: "searchHistory", static: false, private: false, access: { has: obj => "searchHistory" in obj, get: obj => obj.searchHistory }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _locateMessage_decorators, { kind: "method", name: "locateMessage", static: false, private: false, access: { has: obj => "locateMessage" in obj, get: obj => obj.locateMessage }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _bookmarkedTurns_decorators, { kind: "method", name: "bookmarkedTurns", static: false, private: false, access: { has: obj => "bookmarkedTurns" in obj, get: obj => obj.bookmarkedTurns }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _bookmarkReference_decorators, { kind: "method", name: "bookmarkReference", static: false, private: false, access: { has: obj => "bookmarkReference" in obj, get: obj => obj.bookmarkReference }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _locateLegacyBookmark_decorators, { kind: "method", name: "locateLegacyBookmark", static: false, private: false, access: { has: obj => "locateLegacyBookmark" in obj, get: obj => obj.locateLegacyBookmark }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _participants_decorators, { kind: "method", name: "participants", static: false, private: false, access: { has: obj => "participants" in obj, get: obj => obj.participants }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _list_decorators, { kind: "method", name: "list", static: false, private: false, access: { has: obj => "list" in obj, get: obj => obj.list }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _operation_decorators, { kind: "method", name: "operation", static: false, private: false, access: { has: obj => "operation" in obj, get: obj => obj.operation }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _preview_decorators, { kind: "method", name: "preview", static: false, private: false, access: { has: obj => "preview" in obj, get: obj => obj.preview }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _detail_decorators, { kind: "method", name: "detail", static: false, private: false, access: { has: obj => "detail" in obj, get: obj => obj.detail }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _command_decorators, { kind: "method", name: "command", static: false, private: false, access: { has: obj => "command" in obj, get: obj => obj.command }, metadata: _metadata }, null, _instanceExtraInitializers);
            if (_metadata) Object.defineProperty(this, Symbol.metadata, { enumerable: true, configurable: true, writable: true, value: _metadata });
        }
        tasks = __runInitializers(this, _instanceExtraInitializers);
        collaboration;
        messenger;
        memory;
        localCli;
        cliChat;
        skillGovernance;
        history;
        constructor(ctx, tasks, collaboration, messenger, memory, localCli, cliChat, skillGovernance) {
            super(ctx, 'sessivraTaskPanel');
            this.tasks = tasks;
            this.collaboration = collaboration;
            this.messenger = messenger;
            this.memory = memory;
            this.localCli = localCli;
            this.cliChat = cliChat;
            this.skillGovernance = skillGovernance;
            this.history = new MessageHistory(ctx);
            ctx.effect(() => () => this.history.close());
        }
        owner() {
            if (this.ctx.invocation?.peer.principal.kind !== 'owner')
                throw new Error('PANEL_OWNER_REQUIRED');
        }
        async sessionMemory(sessionId, turns) {
            this.owner();
            return this.memory.read(memorySessionId.parse(sessionId), memoryTurns.parse(turns));
        }
        async saveSessionMemory(sessionId, input) {
            this.owner();
            return this.memory.save(memorySessionId.parse(sessionId), memoryEdit.parse(input));
        }
        async listSessionMemories() {
            this.owner();
            return this.memory.list();
        }
        async saveMemoryEntry(sessionId, input) {
            this.owner();
            return this.memory.saveEntry(memorySessionId.parse(sessionId), memoryEntryEdit.parse(input));
        }
        async changeMemoryState(sessionId, input) {
            this.owner();
            return this.memory.change(memorySessionId.parse(sessionId), memoryStateChange.parse(input));
        }
        async listMemoryProposals() {
            this.owner();
            return this.memory.listProposals();
        }
        async decideMemoryProposal(input) {
            this.owner();
            return this.memory.decideProposal(memoryProposalDecision.parse(input));
        }
        governance() {
            if (!this.skillGovernance)
                throw new Error('SKILL_GOVERNANCE_UNAVAILABLE');
            return this.skillGovernance;
        }
        async hubLayoutView() {
            this.owner();
            return this.governance().hubLayoutView();
        }
        async setHubTabPinned(input) {
            this.owner();
            return this.governance().setHubTabPinned(input);
        }
        async skillGovernanceView(query) {
            this.owner();
            return this.governance().view(query);
        }
        async saveSkillPolicy(input) {
            this.owner();
            return this.governance().savePolicy(input);
        }
        async setSkillBudget(input) {
            this.owner();
            return this.governance().setBudget(input);
        }
        async saveSkillBinding(input) {
            this.owner();
            return this.governance().saveBinding(input);
        }
        async deleteSkillBinding(input) {
            this.owner();
            return this.governance().deleteBinding(input);
        }
        async checkSkillUpstream(skillName) {
            this.owner();
            return this.governance().checkUpstream(skillName);
        }
        async previewSkillUpstreamDiff(skillName) {
            this.owner();
            return this.governance().previewUpstreamDiff(skillName);
        }
        async syncSkillUpstream(input) {
            this.owner();
            return this.governance().syncUpstream(input);
        }
        async quarantineSkill(input) {
            this.owner();
            return this.governance().quarantineSkill(input);
        }
        async restoreQuarantinedSkill(input) {
            this.owner();
            return this.governance().restoreQuarantinedSkill(input);
        }
        async compareDuplicateSkills(input) {
            this.owner();
            return this.governance().compareDuplicateSkills(input);
        }
        async extractSkillRubric(input) {
            this.owner();
            return this.governance().extractRubric(input);
        }
        async divertSkillException(input) {
            this.owner();
            return this.governance().divertException(input);
        }
        async skillRubricsForTask(query) {
            this.owner();
            return this.governance().rubricsForTask(query);
        }
        async sessionSkillReceipts(query) {
            this.owner();
            return this.governance().sessionSkillReceipts(query);
        }
        async setSessionGateExemption(input) {
            this.owner();
            return this.governance().setSessionGateExemption(input);
        }
        async setSessionProposalMute(input) {
            this.owner();
            return this.governance().setSessionProposalMute(input);
        }
        async cliStatus() {
            this.owner();
            return this.localCli.status();
        }
        async refreshCliStatus() {
            this.owner();
            return this.localCli.status(true);
        }
        cliChatProviders() {
            this.owner();
            return this.localCli.chatProviders();
        }
        cliChatStatuses() {
            this.owner();
            return this.localCli.chatProviderStatuses();
        }
        cliDetails() {
            this.owner();
            return this.localCli.details();
        }
        async configureCli(input) {
            this.owner();
            return this.localCli.configure(input);
        }
        async enableInstalledClis() {
            this.owner();
            return this.localCli.enableAllInstalled();
        }
        cliRoutingView() {
            this.owner();
            const policy = this.localCli.routingPolicy();
            const runtime = this.cliChat?.runtimeStats() ?? {
                poolSize: 0,
                poolEntries: [],
                cwdLocks: [],
                activeByProvider: { claude: 0, codex: 0, grok: 0, agy: 0 },
                waitingByProvider: { claude: 0, codex: 0, grok: 0, agy: 0 },
            };
            return { policy, runtime };
        }
        async setCliRoutingPolicy(input) {
            this.owner();
            const policy = await this.localCli.setRoutingPolicy(input);
            const runtime = this.cliChat?.runtimeStats() ?? {
                poolSize: 0,
                poolEntries: [],
                cwdLocks: [],
                activeByProvider: { claude: 0, codex: 0, grok: 0, agy: 0 },
                waitingByProvider: { claude: 0, codex: 0, grok: 0, agy: 0 },
            };
            return { policy, runtime };
        }
        cliSessionConfig(sessionId) {
            this.owner();
            const validId = cliSessionIdSchema.parse(sessionId);
            return this.cliChat?.sessionConfigView(validId) ?? { activeProvider: null, settings: {}, capabilities: null, commands: [] };
        }
        async setCliSessionConfig(sessionId, settings) {
            this.owner();
            const validId = cliSessionIdSchema.parse(sessionId);
            const validPatch = cliSettingsPatchSchema.parse(settings);
            if (!this.cliChat)
                return { activeProvider: null, settings: {}, capabilities: null, commands: [] };
            return this.cliChat.updateSessionSettings(validId, validPatch);
        }
        async cliLogin(provider) {
            this.owner();
            return this.localCli.login(provider);
        }
        async searchHistory(query) {
            this.owner();
            return this.history.search(query);
        }
        async locateMessage(location, expectedId) {
            this.owner();
            return readMessageOrigin(this.ctx, messageLocation.parse(location), expectedId || undefined);
        }
        async bookmarkedTurns(sessionId, turns) {
            this.owner();
            return readBookmarkedTurns(this.ctx, sessionId, bookmarkedTurnNumbers.parse(turns));
        }
        async bookmarkReference(origin, turn) {
            this.owner();
            return readBookmarkReference(this.ctx, messageOrigin.parse(origin), bookmarkedTurn.parse(turn));
        }
        async locateLegacyBookmark(quote) {
            this.owner();
            return this.history.locateLegacyBookmark(legacyBookmarkQuote.parse(quote));
        }
        async header(id) {
            const live = this.tasks.transport.live(id);
            if (live)
                return live.session.header;
            const storage = this.ctx.get('sessionPersistence');
            if (storage)
                return (await storage.stat(id))?.header;
            return (await this.ctx.get('sessionController')?.inspect?.(id))?.meta;
        }
        async participants() {
            this.owner();
            const sessions = await this.collaboration.tree();
            const byId = new Map(sessions.map((s) => [s.id, s]));
            const excluded = new Set();
            const memoryEligible = new Set();
            await Promise.all(sessions.map(async (session) => {
                const header = await this.header(session.id).catch(() => null);
                if (!header || managedBySuperagent(header))
                    excluded.add(session.id);
                else if (!header.parentSession && !session.subagent)
                    memoryEligible.add(session.id);
            }));
            return sessions
                .filter((s) => {
                const seen = new Set();
                let parent = s;
                while (parent && !seen.has(parent.id)) {
                    if (excluded.has(parent.id) || isRepositoryAgent(parent.id) || isRepositoryAgent(parent.parentId))
                        return false;
                    seen.add(parent.id);
                    parent = parent.parentId ? byId.get(parent.parentId) : undefined;
                }
                return !s.subagent || s.canMessage;
            })
                .map((s) => ({
                id: s.id,
                label: s.label,
                workspace: workspace(s.workspace),
                child: s.subagent,
                parent: s.parentId ?? null,
                memoryEligible: memoryEligible.has(s.id),
                projectId: this.memory.projectFor(s.id),
            }));
        }
        list(raw) {
            this.owner();
            const q = panelQuery.parse(raw);
            const active = this.tasks.panelTasks();
            const rows = q.view === 'history' ? this.tasks.panelHistory().map(({ task }) => task) : active;
            const scopeNames = new Map();
            for (const task of [...active, ...(q.view === 'history' ? rows : [])]) {
                if (!scopeNames.has(task.scopeId) || task.scopeLabel)
                    scopeNames.set(task.scopeId, {
                        id: task.scopeId,
                        label: task.scopeLabel ?? task.title,
                        coordinator: task.coordinator.id,
                    });
            }
            const groups = [...scopeNames.values()];
            const scopes = [...new Set(rows.map((t) => t.coordinator.cwd))];
            const directory = workspace(q.workspace);
            const filtered = rows.filter((t) => (!directory || t.coordinator.cwd === directory) &&
                (!q.coordinator || q.coordinator === t.coordinator.id) &&
                (!q.assignee || q.assignee === t.assignee.id) &&
                (!q.scope || q.scope === t.scopeId) &&
                (!q.status || q.status === t.status) &&
                (!q.search ||
                    [t.title, t.goal, t.id, t.scopeLabel].some((s) => s?.toLowerCase().includes(q.search.toLowerCase()))));
            const allowed = new Set(filtered.map((t) => t.id));
            const attention = [];
            const seen = new Set();
            for (const t of active.filter((t) => allowed.has(t.id) && !['completed', 'cancelled', 'failed'].includes(t.status))) {
                for (const question of t.questions)
                    if (!question.mergedInto && question.status !== 'resolved' && !seen.has(question.id)) {
                        seen.add(question.id);
                        attention.push({
                            key: question.id,
                            taskId: t.id,
                            kind: '待回答',
                            title: question.question,
                            affected: question.taskIds,
                        });
                    }
                const kind = t.uncertain
                    ? '投递不确定'
                    : t.status === 'review'
                        ? '待验收'
                        : t.status === 'blocked'
                            ? '受阻'
                            : t.appliedRevision > 0 && !t.adopted
                                ? '待同步'
                                : undefined;
                if (kind)
                    attention.push({ key: t.id, taskId: t.id, kind, title: t.title, affected: [t.id] });
            }
            const needsAction = new Set(attention.flatMap((entry) => entry.affected));
            const key = (t) => ({
                priority: q.sort !== 'recent' && needsAction.has(t.id) ? 0 : 1,
                updatedAt: t.updatedAt,
                id: t.id,
            });
            const compare = (a, b) => a.priority - b.priority || b.updatedAt - a.updatedAt || a.id.localeCompare(b.id);
            const sorted = filtered.sort((a, b) => compare(key(a), key(b)));
            const after = q.cursor ? sorted.filter((entry) => compare(key(entry), q.cursor) > 0) : sorted;
            const page = after.slice(0, 40);
            return {
                attention,
                groups,
                workspaces: scopes,
                total: sorted.length,
                next: after.length > page.length ? key(page[page.length - 1]) : null,
                items: page.map((t) => ({
                    id: t.id,
                    title: t.title,
                    status: t.status,
                    label: labels[t.status],
                    coordinator: t.coordinator.id,
                    assignee: t.assignee.id,
                    updatedAt: t.updatedAt,
                    revision: t.revision,
                    appliedRevision: t.appliedRevision,
                    wait: 'queueReason' in t ? t.queueReason : null,
                })),
            };
        }
        operation(id) {
            this.owner();
            return this.tasks.panelOperation(id);
        }
        async preview(id, index) {
            this.owner();
            const task = this.tasks.panelLookup(id);
            if (!task)
                throw new Error('TASK_NOT_FOUND');
            await this.tasks.transport.validate(task);
            const artifact = taskFiles(task)[index];
            if (!artifact)
                throw new Error('该产物记录已更新，请重新打开详情');
            const inside = (directory, path) => {
                const name = relative(directory, path);
                return !!name && !isAbsolute(name) && name !== '..' && !name.startsWith('..' + sep);
            };
            const path = resolve(task.assignee.cwd, artifact);
            if (!inside(task.assignee.cwd, path) ||
                !/^\.(txt|md|markdown|csv|json|yaml|yml|log|diff|patch|js|ts|tsx|py|css|html)$/i.test(extname(path)))
                throw new Error('此产物请在原执行会话或工作目录中查看');
            const [root, actual] = await Promise.all([realpath(task.assignee.cwd), realpath(path)]);
            if (!inside(root, actual) || !(await stat(actual)).isFile())
                throw new Error('仅可预览执行目录中的普通文件');
            const handle = await open(actual, 'r');
            try {
                const limit = 32 * 1024;
                const info = await handle.stat();
                if (!info.isFile())
                    throw new Error('仅可预览普通文件');
                const bytes = Buffer.alloc(limit);
                const { bytesRead } = await handle.read(bytes, 0, limit, 0);
                if (bytes.subarray(0, bytesRead).includes(0))
                    throw new Error('此文件请在原工作目录中查看');
                return { name: artifact, text: bytes.toString('utf8', 0, bytesRead), truncated: info.size > bytesRead };
            }
            finally {
                await handle.close();
            }
        }
        async detail(id) {
            this.owner();
            const live = this.tasks.panelDetail(id);
            if (live) {
                const skillVerification = this.skillGovernance
                    ? await this.skillGovernance.verifyTaskContract(live).catch(() => undefined)
                    : undefined;
                return skillVerification ? { ...live, skillVerification } : live;
            }
            const archive = this.tasks.archivedTask(id);
            if (!archive)
                throw new Error('TASK_NOT_FOUND');
            return {
                ...archive.task,
                questions: archive.questions,
                deliveries: archive.events,
                archivedAt: archive.archivedAt,
                actions: [],
                token: '',
                runtime: '历史',
                uncertain: false,
                queueReason: null,
                adopted: archive.task.revision === archive.task.appliedRevision,
            };
        }
        async coordinator(id) {
            requireSessivraSession(id);
            const live = this.tasks.transport.live(id);
            if (live) {
                this.tasks.transport.caller(live);
                return live;
            }
            const meta = await this.header(id);
            if (meta && managedBySuperagent(meta))
                throw new Error('SUPERAGENT_OWNS_SESSION');
            const controller = this.ctx.get('sessionController');
            if (!controller)
                throw new Error('TASK_SESSION_CONTROLLER_UNAVAILABLE');
            const result = await controller.resolveAgent(id);
            if ('error' in result)
                throw result.error;
            const resumed = this.tasks.transport.live(id);
            if (!resumed)
                throw new Error('TASK_SESSION_UNAVAILABLE');
            return resumed;
        }
        async create(c, fingerprint) {
            if (c.assignee)
                requireSessivraSession(c.assignee);
            if (!!c.coordinator === !!c.coordinatorDirectory)
                throw new Error('CHOOSE_ONE_COORDINATOR');
            for (const directory of [c.coordinatorDirectory, c.cwd]) {
                if (directory && (!isAbsolute(directory) || !(await stat(directory).catch(() => null))?.isDirectory()))
                    throw new Error('请选择存在的绝对工作目录');
            }
            const coordinatorId = c.coordinator ?? 'sessivra-coordinator-' + c.operationId;
            const requestId = 'panel-' + c.operationId;
            const id = taskIdFor(coordinatorId, requestId);
            const previous = this.tasks.panelLookup(id);
            if (previous) {
                if (previous.panelReceipts?.[requestId] !== fingerprint)
                    throw new Error('TASK_REQUEST_ID_CONFLICT');
                return { id };
            }
            if (c.origin)
                await readMessageOrigin(this.ctx, c.origin, c.origin.messageId);
            if (c.coordinatorDirectory) {
                const controller = this.ctx.get('sessionController');
                if (!controller)
                    throw new Error('TASK_SESSION_CONTROLLER_UNAVAILABLE');
                const known = await this.header(coordinatorId);
                if (known && known.cwd !== c.coordinatorDirectory)
                    throw new Error('TASK_REQUEST_ID_CONFLICT');
                if (!known) {
                    const created = await controller.create({ sessionId: coordinatorId, cwd: c.coordinatorDirectory });
                    if (created.sessionId !== coordinatorId)
                        throw new Error('TASK_COORDINATOR_ID_CHANGED');
                    await controller.rename({ sessionId: coordinatorId, title: '协调 · ' + c.title });
                }
            }
            const owner = await this.coordinator(coordinatorId);
            this.tasks.transport.caller(owner);
            const assign = async (target) => {
                const assigned = await this.tasks.assign(owner, {
                    requestId,
                    target,
                    title: c.title,
                    goal: c.goal,
                    acceptance: c.acceptance,
                    scope: c.scope ?? requestId,
                    resources: c.resources,
                    requiredQuestions: c.requiredQuestions,
                    ...(c.origin ? { origin: c.origin } : {}),
                }, { scopeLabel: c.scopeLabel, fingerprint });
                await this.skillGovernance?.bindTaskContract({
                    taskId: assigned.id,
                    assigneeId: assigned.assignee.id,
                    cwd: assigned.assignee.cwd,
                    title: c.title,
                    goal: c.goal,
                    resources: c.resources,
                    taskType: c.taskType,
                }).catch(() => { });
                return assigned;
            };
            if (c.assignee) {
                await this.messenger.selectRecipient(owner, c.assignee, c.title, requestId, false);
                await assign(c.assignee);
            }
            else {
                const child = await this.collaboration.createChild(owner, { requestId, label: c.title, prompt: c.goal, cwd: c.cwd, reasoningEffort: c.reasoningEffort, cliProvider: c.cliProvider, taskType: c.taskType }, new AbortController().signal, async (target) => {
                    const t = await assign(target);
                    return { id: t.id, taskId: t.id, status: t.status };
                }, false);
                if (child.status === 'not-confirmed')
                    throw new Error('CHILD_CREATION_NOT_CONFIRMED: ' + child.id + (child.error ? ': ' + child.error : ''));
            }
            return { id };
        }
        async command(raw) {
            this.owner();
            const c = panelCommand.parse(raw);
            const fingerprint = createHash('sha256').update(JSON.stringify(c)).digest('hex');
            if (c.action === 'create')
                return this.create(c, fingerprint);
            const op = { taskId: c.taskId, operationId: c.operationId, expected: c.expected, fingerprint };
            if (c.action === 'archive') {
                await this.tasks.archiveTask(op);
                return { id: c.taskId };
            }
            const t = this.tasks.panelLookup(c.taskId);
            if (!t)
                throw new Error('TASK_NOT_FOUND');
            const owner = await this.coordinator(t.coordinator.id);
            switch (c.action) {
                case 'update':
                    await this.tasks.update(owner, { ...c, revision: t.revision }, op);
                    break;
                case 'answer':
                    await this.tasks.decide(owner, { ...c, authority: 'user' }, op);
                    break;
                case 'review':
                    await this.tasks.review(owner, { ...c, revision: t.revision, decisionRevision: t.decisionRevision }, op);
                    break;
                case 'reconcile':
                    await this.tasks.reconcile(owner, t.id, op);
                    break;
                default:
                    if (!('reason' in c))
                        throw new Error('TASK_ACTION_UNAVAILABLE');
                    await this.tasks.control(owner, { taskId: t.id, revision: t.revision, action: c.action, reason: c.reason }, op);
            }
            return { id: t.id };
        }
    };
})();
export { SessivraPanel };
