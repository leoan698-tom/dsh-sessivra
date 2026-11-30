import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { ToolDefinition } from '@deepseek-ai/dsh-tools';
import type {} from '@deepseek-ai/dsh-system-prompt';
import { z } from 'zod';
import { workspace } from './core.js';
import { docManageTabInput } from './doc-contract.js';
import { DOC_COMMENT_MAX, DOC_CONTENT_MAX, DOC_MAX_TABS, DOC_QUOTE_MAX, DOC_TITLE_MAX, docDomainSpec } from './doc-schema.js';
import { DocsService } from './docs.js';
import { SessivraDocsRemote } from './doc-service.js';
import { persistWithContentionRetry } from './storage-write.js';

const id = z.string().trim().min(1).max(160);
const title = z.string().trim().min(1).max(DOC_TITLE_MAX);
const tabTitle = z.string().trim().min(1).max(120);
const content = z.string().max(DOC_CONTENT_MAX);
const quote = z.string().min(1).max(DOC_QUOTE_MAX);
const commentBody = z.string().trim().min(1).max(DOC_COMMENT_MAX);

const docRules = `Sessivra Docs (collaborative side-by-side documents):
- When the user asks for a proposal, spec, plan, report, structured table, or any substantial document that benefits from side-by-side editing and review, create or update a collaborative document with doc_create / doc_update instead of dumping the entire document into chat.
- For multi-part documents (e.g. proposal + architecture + schedule), you can organize sections into multiple tabs via tabs in doc_create or doc_manage_tab.
- Keep your chat reply concise: summarize what you wrote or changed and point out key open questions for the user to review in the doc pane.
- Whenever you make an uncertain assumption or want user confirmation on a specific sentence, rule, or table cell, call doc_comment with an exact quote from the document so the user sees a yellow highlight and margin comment they can reply to directly.
- When the user asks for proposed edits / tracked changes (or when making sensitive wording changes the user should approve first), use doc_suggest instead of direct overwrite so the user can review the red/green diff and Accept or Reject each suggestion.
- Before calling doc_update, make sure you have the latest expectedRevision (call doc_read if the user may have edited the doc or after a conflict). Prefer targeted edits (oldText/newText) for small revisions and full content only for major rewrites.
- When the user sends feedback from a doc comment (referencing docId and commentId), apply the requested document edit with doc_update (or doc_suggest if asked for suggestions) and reply inside that thread using doc_reply_comment (set resolve=true when the feedback is fully addressed).`;

const SUPPORTED_SCHEMA_KEYS = new Set([
  'type',
  'oneOf',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'enum',
  'const',
  'title',
  'description',
  'default',
]);

function sanitizeToolSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(sanitizeToolSchema);
  if (!node || typeof node !== 'object') return node;
  const src = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(src)) {
    if (!SUPPORTED_SCHEMA_KEYS.has(key) || value === undefined) continue;
    if (key === 'properties' && value && typeof value === 'object' && !Array.isArray(value)) {
      const props: Record<string, unknown> = {};
      for (const [propName, propSchema] of Object.entries(value as Record<string, unknown>)) {
        props[propName] = sanitizeToolSchema(propSchema);
      }
      out.properties = props;
    } else if (key === 'items' || key === 'oneOf' || (key === 'additionalProperties' && typeof value === 'object')) {
      out[key] = sanitizeToolSchema(value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

export async function installDocs(ctx: Context, isForeign: (agent: Agent) => boolean): Promise<DocsService> {
  const domain = await ctx.storageDomain.open(docDomainSpec);
  const docs = new DocsService({
    read: () => domain.global.get(),
    write: state => persistWithContentionRetry(() => domain.global.set(state)),
  });
  new SessivraDocsRemote(ctx, docs);
  ctx.effect(() => async () => {
    await docs.close();
    await domain.close();
  });

  const caller = (agent: Agent | undefined) => {
    if (!agent) throw new Error('CALLER_REQUIRED');
    if (isForeign(agent)) throw new Error('SUPERAGENT_OWNS_SESSION');
    return agent;
  };

  const register = <S extends z.ZodType>(
    name: string,
    description: string,
    schema: S,
    execute: (args: z.output<S>, exec: Parameters<ToolDefinition['execute']>[1]) => Promise<unknown>,
  ) => {
    const parameters = sanitizeToolSchema(
      JSON.parse(JSON.stringify(z.toJSONSchema(schema, { target: 'draft-7' }))),
    ) as ToolDefinition['parameters'];
    ctx.tools.register({
      name,
      description,
      parameters,
      output: { schema: {}, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
      execute: async (raw, exec) => {
        exec.signal.throwIfAborted();
        if (exec.agent && isForeign(exec.agent)) throw new Error('SUPERAGENT_OWNS_SESSION');
        return execute(schema.parse(raw), exec);
      },
    });
  };

  register(
    'doc_list',
    'List collaborative documents in the current session (or across all sessions when includeAll=true). Returns document IDs, titles, revisions, tab counts, and open comment/suggestion counts.',
    z.object({ includeAll: z.boolean().optional() }).strict(),
    async (args, exec) => {
      const agent = caller(exec.agent);
      return { docs: docs.list({ sessionId: agent.id, includeAll: args.includeAll }) };
    },
  );

  register(
    'doc_create',
    'Create a new collaborative Markdown document displayed side-by-side in the user\'s Doc pane. Supports optional multi-tab structure and initial margin comments highlighting uncertain assumptions for the user to confirm.',
    z
      .object({
        title,
        content: content.default(''),
        tabs: z.array(z.object({ title: tabTitle, content }).strict()).max(DOC_MAX_TABS).optional(),
        comments: z
          .array(z.object({ quote, occurrence: z.number().int().min(0).optional(), body: commentBody }).strict())
          .max(20)
          .optional(),
      })
      .strict(),
    async (args, exec) => {
      const agent = caller(exec.agent);
      const doc = await docs.create({
        sessionId: agent.id,
        workspace: workspace(agent.session.header.cwd),
        title: args.title,
        content: args.content,
        tabs: args.tabs,
        author: 'assistant',
        comments: args.comments,
      });
      return {
        id: doc.id,
        title: doc.title,
        revision: doc.revision,
        openComments: doc.comments.length,
        ...(doc.tabs ? { tabs: doc.tabs.map(t => ({ id: t.id, title: t.title })) } : {}),
      };
    },
  );

  register(
    'doc_read',
    'Read the full title, Markdown content, tabs, current revision, inline comments, pending suggestions, and version history summary of a collaborative document.',
    z.object({ docId: id }).strict(),
    async (args, exec) => {
      caller(exec.agent);
      const doc = docs.get(args.docId);
      return {
        ...doc,
        history: (doc.history ?? []).map(h => ({
          revision: h.revision,
          title: h.title,
          author: h.author,
          ...(h.summary ? { summary: h.summary } : {}),
          createdAt: h.createdAt,
        })),
      };
    },
  );

  register(
    'doc_update',
    'Update a collaborative document (or a specific tabId). Pass expectedRevision from the latest doc_create/doc_read/doc_update. Provide either targeted edits ([{ oldText, newText, occurrence? }]) for local changes, or full content for a full rewrite, and optionally a new title and summary.',
    z
      .object({
        docId: id,
        expectedRevision: z.number().int().positive(),
        tabId: id.optional(),
        title: title.optional(),
        content: content.optional(),
        summary: z.string().max(300).optional(),
        edits: z
          .array(
            z
              .object({
                oldText: z.string().min(1).max(DOC_CONTENT_MAX),
                newText: z.string().max(DOC_CONTENT_MAX),
                occurrence: z.number().int().min(0).optional(),
              })
              .strict(),
          )
          .min(1)
          .max(40)
          .optional(),
      })
      .strict(),
    async (args, exec) => {
      caller(exec.agent);
      const updated = await docs.update({
        docId: args.docId,
        expectedRevision: args.expectedRevision,
        author: 'assistant',
        tabId: args.tabId,
        title: args.title,
        content: args.content,
        edits: args.edits,
        summary: args.summary,
      });
      return { id: updated.id, title: updated.title, revision: updated.revision, updatedAt: updated.updatedAt };
    },
  );

  register(
    'doc_suggest',
    'Propose a non-destructive tracked-change suggestion (oldText -> newText) on a collaborative document so the user can review the diff and explicitly Accept or Reject it.',
    z
      .object({
        docId: id,
        tabId: id.optional(),
        oldText: z.string().min(1).max(DOC_CONTENT_MAX),
        newText: content,
        occurrence: z.number().int().min(0).optional(),
        reason: z.string().max(DOC_COMMENT_MAX).optional(),
      })
      .strict(),
    async (args, exec) => {
      caller(exec.agent);
      const result = await docs.addSuggestion({
        docId: args.docId,
        author: 'assistant',
        tabId: args.tabId,
        oldText: args.oldText,
        newText: args.newText,
        occurrence: args.occurrence,
        reason: args.reason,
      });
      return { docId: result.doc.id, revision: result.doc.revision, suggestion: result.suggestion };
    },
  );

  register(
    'doc_manage_tab',
    'Add, rename, or remove a tab inside a collaborative document. Pass action="add" (requires title, optional content), action="rename" (requires tabId and title), or action="remove" (requires tabId).',
    z
      .object({
        docId: id,
        action: z.enum(['add', 'rename', 'remove']),
        tabId: id.optional(),
        title: tabTitle.optional(),
        content: content.optional(),
      })
      .strict(),
    async (args, exec) => {
      caller(exec.agent);
      const parsed = docManageTabInput.parse(args);
      const result = await docs.manageTab({ ...parsed, author: 'assistant' });
      return {
        docId: result.doc.id,
        revision: result.doc.revision,
        ...(result.tabId ? { tabId: result.tabId } : {}),
        ...(result.doc.tabs ? { tabs: result.doc.tabs.map(t => ({ id: t.id, title: t.title })) } : {}),
      };
    },
  );

  register(
    'doc_comment',
    'Highlight an exact text quote inside a collaborative document and post an inline margin comment asking the user a clarifying question or explaining an assumption.',
    z
      .object({
        docId: id,
        tabId: id.optional(),
        quote,
        occurrence: z.number().int().min(0).optional(),
        body: commentBody,
      })
      .strict(),
    async (args, exec) => {
      caller(exec.agent);
      const result = await docs.addComment({
        docId: args.docId,
        author: 'assistant',
        tabId: args.tabId,
        quote: args.quote,
        occurrence: args.occurrence,
        body: args.body,
      });
      return { docId: result.doc.id, revision: result.doc.revision, comment: result.comment };
    },
  );

  register(
    'doc_reply_comment',
    'Reply to an inline comment thread on a collaborative document. Set resolve=true if the user\'s feedback has been fully addressed.',
    z
      .object({
        docId: id,
        commentId: id,
        body: commentBody,
        resolve: z.boolean().optional(),
      })
      .strict(),
    async (args, exec) => {
      caller(exec.agent);
      const result = await docs.replyComment({
        docId: args.docId,
        commentId: args.commentId,
        author: 'assistant',
        body: args.body,
        resolve: args.resolve,
      });
      return { docId: result.doc.id, revision: result.doc.revision, comment: result.comment };
    },
  );

  register(
    'doc_resolve_comment',
    'Mark an inline comment thread as resolved or reopen it.',
    z
      .object({
        docId: id,
        commentId: id,
        status: z.enum(['open', 'resolved']),
      })
      .strict(),
    async (args, exec) => {
      caller(exec.agent);
      const result = await docs.setCommentStatus({
        docId: args.docId,
        commentId: args.commentId,
        author: 'assistant',
        status: args.status,
      });
      return { docId: result.doc.id, revision: result.doc.revision, comment: result.comment };
    },
  );

  ctx.inject(['systemPrompt'], c => {
    c.effect(() =>
      c.systemPrompt.section({
        name: 'sessivra-docs-rules',
        order: 2820,
        interpolate: false,
        text: ({ agent }) => (agent && isForeign(agent) ? '' : docRules),
      }),
    );
    c.effect(() =>
      c.systemPrompt.context({
        name: 'sessivra-current-docs',
        order: 135,
        required: false,
        interpolate: false,
        text: ({ agent }) => (agent && !isForeign(agent) ? docs.promptSnapshot(agent.id) : ''),
      }),
    );
  });

  return docs;
}
