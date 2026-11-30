import type { Context } from '@deepseek-ai/cordis';
import type { ChildTransport } from './core.js';
/** Use native child ownership and preserve plugin attribution on hosts that
 * export the queue and steer adapters. */
export declare function childTransport(ctx: Context): ChildTransport;
