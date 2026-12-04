import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import { TerminalManager } from './terminal-engine.js';
export declare function installTerminals(ctx: Context, isForeign: (agent: Agent) => boolean): Promise<TerminalManager>;
