import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import { DocsService } from './docs.js';
export declare function installDocs(ctx: Context, isForeign: (agent: Agent) => boolean): Promise<DocsService>;
