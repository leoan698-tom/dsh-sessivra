import type { Context } from '@deepseek-ai/cordis';
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import {
  terminalAddAllowRuleInput,
  terminalDecideApprovalInput,
  terminalDeletePathInput,
  terminalDeleteProfileInput,
  terminalDownloadFileInput,
  terminalListFilesInput,
  terminalListProfilesInput,
  terminalMkdirInput,
  terminalOpenSessionInput,
  terminalReadFileInput,
  terminalReadRawInput,
  terminalReadScreenInput,
  terminalRemoveAllowRuleInput,
  terminalResizeInput,
  terminalRunUserCommandInput,
  terminalSampleMetricsInput,
  terminalSessionIdInput,
  terminalSetControlModeInput,
  terminalTestConnectionInput,
  terminalUploadFileInput,
  terminalUpsertProfileInput,
  terminalWriteFileInput,
  terminalWriteInput,
} from './terminal-contract.js';
import type { TerminalManager } from './terminal-engine.js';

export class SessivraTerminalsRemote extends TypertRemoteService {
  constructor(
    ctx: Context,
    private readonly manager: TerminalManager,
  ) {
    super(ctx, 'sessivraTerminals');
  }

  private owner() {
    if (this.ctx.invocation?.peer.principal.kind !== 'owner') {
      throw new Error('TERMINAL_OWNER_REQUIRED');
    }
  }

  @Remote async listProfiles(raw: unknown = {}) {
    this.owner();
    const input = terminalListProfilesInput.parse(raw ?? {});
    return { profiles: await this.manager.listProfiles(Boolean(input.refreshBuiltins)) };
  }

  @Remote async upsertProfile(raw: unknown) {
    this.owner();
    const input = terminalUpsertProfileInput.parse(raw);
    return { profile: await this.manager.upsertProfile(input) };
  }

  @Remote async deleteProfile(raw: unknown) {
    this.owner();
    const input = terminalDeleteProfileInput.parse(raw);
    return { deleted: await this.manager.deleteProfile(input.profileId) };
  }

  @Remote async testConnection(raw: unknown) {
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

  @Remote async addAllowRule(raw: unknown) {
    this.owner();
    const input = terminalAddAllowRuleInput.parse(raw);
    return { profile: await this.manager.addAllowRule(input.profileId, input.pattern, input.match, input.note) };
  }

  @Remote async removeAllowRule(raw: unknown) {
    this.owner();
    const input = terminalRemoveAllowRuleInput.parse(raw);
    return { profile: await this.manager.removeAllowRule(input.profileId, input.ruleId) };
  }

  @Remote listSessions() {
    this.owner();
    const state = this.manager.listSessions();
    return { ...state, controlModes: ['shared', 'agent-busy', 'user-locked'] as const };
  }

  @Remote async openSession(raw: unknown) {
    this.owner();
    const input = terminalOpenSessionInput.parse(raw);
    return { session: await this.manager.openSession(input) };
  }

  @Remote readScreen(raw: unknown) {
    this.owner();
    const input = terminalReadScreenInput.parse(raw);
    return this.manager.readScreen(input.termSessionId, input.afterRevision, input.maxLines);
  }

  @Remote readRawOutput(raw: unknown) {
    this.owner();
    const input = terminalReadRawInput.parse(raw);
    return this.manager.readRawOutput(input.termSessionId, input.afterSeq);
  }

  @Remote async writeInput(raw: unknown) {
    this.owner();
    const input = terminalWriteInput.parse(raw);
    const { screen, raw: rawSlice } = await this.manager.writeUserInputAndRead(
      input.termSessionId,
      input.data,
      input.afterSeq,
    );
    return { ok: true, screen, raw: rawSlice };
  }

  @Remote async runUserCommand(raw: unknown) {
    this.owner();
    const input = terminalRunUserCommandInput.parse(raw);
    const { screen, raw: rawSlice } = await this.manager.runUserCommandAndRead(
      input.termSessionId,
      input.command,
      input.afterSeq,
    );
    return { ok: true, screen, raw: rawSlice };
  }

  @Remote setControlMode(raw: unknown) {
    this.owner();
    const input = terminalSetControlModeInput.parse(raw);
    return { session: this.manager.setControlMode(input.termSessionId, input.mode) };
  }

  @Remote async interruptSession(raw: unknown) {
    this.owner();
    const input = terminalSessionIdInput.parse(raw);
    return { session: await this.manager.interruptSession(input.termSessionId) };
  }

  @Remote resizeSession(raw: unknown) {
    this.owner();
    const input = terminalResizeInput.parse(raw);
    this.manager.resizeSession(input.termSessionId, input.cols, input.rows);
    return { ok: true };
  }

  @Remote async closeSession(raw: unknown) {
    this.owner();
    const input = terminalSessionIdInput.parse(raw);
    return { closed: await this.manager.closeSession(input.termSessionId) };
  }

  @Remote async decideApproval(raw: unknown) {
    this.owner();
    const input = terminalDecideApprovalInput.parse(raw);
    return this.manager.decideApproval(input);
  }

  @Remote async sampleMetrics(raw: unknown) {
    this.owner();
    const input = terminalSampleMetricsInput.parse(raw);
    return this.manager.sampleMetrics(input.termSessionId);
  }

  @Remote async listFiles(raw: unknown) {
    this.owner();
    const input = terminalListFilesInput.parse(raw);
    return this.manager.listFiles(input.termSessionId, input.path);
  }

  @Remote async readFile(raw: unknown) {
    this.owner();
    const input = terminalReadFileInput.parse(raw);
    return this.manager.readFile(input.termSessionId, input.path, input.maxBytes);
  }

  @Remote async writeFile(raw: unknown) {
    this.owner();
    const input = terminalWriteFileInput.parse(raw);
    return this.manager.writeFile(input.termSessionId, input.path, input.content);
  }

  @Remote async uploadFile(raw: unknown) {
    this.owner();
    const input = terminalUploadFileInput.parse(raw);
    return this.manager.uploadFile(input.termSessionId, input.dirPath, input.fileName, input.dataBase64);
  }

  @Remote async downloadFile(raw: unknown) {
    this.owner();
    const input = terminalDownloadFileInput.parse(raw);
    return this.manager.downloadFile(input.termSessionId, input.path, input.maxBytes);
  }

  @Remote async mkdirPath(raw: unknown) {
    this.owner();
    const input = terminalMkdirInput.parse(raw);
    return this.manager.mkdirPath(input.termSessionId, input.dirPath, input.name);
  }

  @Remote async deletePath(raw: unknown) {
    this.owner();
    const input = terminalDeletePathInput.parse(raw);
    return this.manager.deletePath(input.termSessionId, input.path);
  }
}
