import { z } from 'zod';
export const memorySessionId = z.string().min(1).max(256);
export const memoryTurns = z.array(z.number().int().nonnegative()).max(100);
export const memoryMaxLength = 2000;
export const memoryText = z.string().trim().min(1).max(memoryMaxLength);
export const memoryEdit = z.object({ revision: z.number().int().nonnegative(), text: memoryText }).strict();
export const memoryRecord = z.object({
    id: z.string().uuid(),
    revision: z.number().int().positive(),
    text: memoryText,
    updatedAt: z.number().int().nonnegative(),
}).strict();
