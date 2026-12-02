import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { workspace } from './core.js';
import {
  docAddCommentInput,
  docAddSuggestionInput,
  docBoardPatchInput,
  docCreateInput,
  docDecideSuggestionInput,
  docDeleteCommentInput,
  docImportWorkspaceInput,
  docListQuery,
  docListWorkspaceFilesInput,
  docManageTabInput,
  docReplyCommentInput,
  docRestoreVersionInput,
  docSaveWorkspaceInput,
  docSetCommentStatusInput,
  docSheetPatchInput,
  docUpdateInput,
} from './doc-contract.js';
import type { DocsService } from './docs.js';

export class SessivraDocsRemote extends TypertRemoteService {
  constructor(
    ctx: Context,
    private docs: DocsService,
  ) {
    super(ctx, 'sessivraDocs');
  }

  private owner() {
    if (this.ctx.invocation?.peer.principal.kind !== 'owner') throw new Error('DOC_OWNER_REQUIRED');
  }

  private async resolveWorkspace(sessionId: string): Promise<string | null> {
    const live = this.ctx.agents.list().find(agent => agent.id === sessionId);
    if (live) return workspace(live.session.header.cwd);
    const controller = this.ctx.get('sessionController');
    if (controller?.inspect) {
      const inspected = await controller.inspect(sessionId).catch(() => null);
      if (inspected) return workspace(inspected.meta.cwd);
    }
    const persistence = this.ctx.get('sessionPersistence');
    if (persistence) {
      const info = await persistence.stat(sessionId as Agent['id']).catch(() => null);
      if (info) return workspace(info.header.cwd);
    }
    return null;
  }

  @Remote list(raw: unknown = {}) {
    this.owner();
    const query = docListQuery.parse(raw ?? {});
    return { docs: this.docs.list(query) };
  }

  @Remote get(docId: string) {
    this.owner();
    return this.docs.get(docId);
  }

  @Remote async create(raw: unknown) {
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

  @Remote update(raw: unknown) {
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

  @Remote patchSheet(raw: unknown) {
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

  @Remote patchBoard(raw: unknown) {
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

  @Remote deleteDoc(docId: string) {
    this.owner();
    return this.docs.remove(docId);
  }

  @Remote manageTab(raw: unknown) {
    this.owner();
    const input = docManageTabInput.parse(raw);
    return this.docs.manageTab({ ...input, author: 'user' });
  }

  @Remote addSuggestion(raw: unknown) {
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

  @Remote decideSuggestion(raw: unknown) {
    this.owner();
    const input = docDecideSuggestionInput.parse(raw);
    return this.docs.decideSuggestion({
      docId: input.docId,
      suggestionId: input.suggestionId,
      author: 'user',
      decision: input.decision,
    });
  }

  @Remote restoreVersion(raw: unknown) {
    this.owner();
    const input = docRestoreVersionInput.parse(raw);
    return this.docs.restoreVersion({
      docId: input.docId,
      revision: input.revision,
      author: 'user',
    });
  }

  @Remote addComment(raw: unknown) {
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

  @Remote replyComment(raw: unknown) {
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

  @Remote setCommentStatus(raw: unknown) {
    this.owner();
    const input = docSetCommentStatusInput.parse(raw);
    return this.docs.setCommentStatus({
      docId: input.docId,
      commentId: input.commentId,
      author: 'user',
      status: input.status,
    });
  }

  @Remote deleteComment(raw: unknown) {
    this.owner();
    const input = docDeleteCommentInput.parse(raw);
    return this.docs.deleteComment(input);
  }

  @Remote async listWorkspaceFiles(raw: unknown) {
    this.owner();
    const input = docListWorkspaceFilesInput.parse(raw);
    const cwd = await this.resolveWorkspace(input.sessionId);
    return { workspace: cwd, files: await this.docs.listWorkspaceMarkdown(cwd) };
  }

  @Remote async importWorkspaceFile(raw: unknown) {
    this.owner();
    const input = docImportWorkspaceInput.parse(raw);
    const cwd = await this.resolveWorkspace(input.sessionId);
    return this.docs.importWorkspaceFile({
      sessionId: input.sessionId,
      workspaceDir: cwd,
      relativePath: input.relativePath,
    });
  }

  @Remote async saveWorkspaceFile(raw: unknown) {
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
}
