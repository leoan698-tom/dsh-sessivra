import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import { type DocCommentAnchor } from './doc-schema.js';
import { DocsService } from './docs.js';
export declare function anchorFromRef(ref: string | undefined): DocCommentAnchor | undefined;
export declare function installDocs(ctx: Context, isForeign: (agent: Agent) => boolean): Promise<DocsService>;
