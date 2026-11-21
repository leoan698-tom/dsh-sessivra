import type { Context } from '@deepseek-ai/cordis';
import { type MemoryEdit, type MemoryRecord, type MemoryView } from './session-memory-contract.js';
declare module '@deepseek-ai/dsh-llm' {
    interface MessageSourceMap {
        'sessivra-session-memory': {
            kind: 'sessivra-session-memory';
            form: 'snapshot';
            memory: MemoryRecord;
        };
        'sessivra-session-memory-cleared': {
            kind: 'sessivra-session-memory-cleared';
            form: 'notice';
        };
    }
}
export declare function installSessionMemory(ctx: Context): Promise<{
    read(id: string, turns: number[]): Promise<MemoryView>;
    save(id: string, input: MemoryEdit): Promise<MemoryRecord>;
}>;
