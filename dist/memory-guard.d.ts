export interface ValidatedMemoryInput {
    text: string;
    title?: string;
    scopePaths?: string[];
}
export declare function normalizeScopePath(raw: string): string;
export declare function validateMemoryContent(input: {
    text: string;
    title?: string;
    scopePaths?: readonly string[];
}): ValidatedMemoryInput;
export declare function deriveMemoryTitle(entry: {
    title?: string;
    text: string;
}, maxLen?: number): string;
export declare function matchesScopePaths(scopePaths: readonly string[] | undefined, activePaths: readonly string[] | undefined): boolean;
