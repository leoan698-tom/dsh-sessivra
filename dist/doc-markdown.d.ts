import type { DocComment } from './doc-schema.js';
export interface DocOutlineItem {
    blockIndex: number;
    level: 1 | 2 | 3 | 4;
    text: string;
}
export type DocBlock = {
    type: 'heading';
    level: 1 | 2 | 3 | 4;
    text: string;
} | {
    type: 'paragraph';
    text: string;
} | {
    type: 'table';
    headers: string[];
    rows: string[][];
} | {
    type: 'list';
    ordered: boolean;
    items: {
        text: string;
        checked?: boolean;
    }[];
} | {
    type: 'blockquote';
    text: string;
} | {
    type: 'code';
    language: string;
    code: string;
} | {
    type: 'image';
    alt: string;
    src: string;
} | {
    type: 'hr';
};
export interface DiffLine {
    kind: 'same' | 'removed' | 'added';
    text: string;
}
export declare function isSafeImageSrc(src: string): boolean;
export declare function computeLineDiff(before: string, after: string): DiffLine[];
export interface HighlightSegment {
    text: string;
    commentId?: string;
}
export declare function parseMarkdownBlocks(markdown: string): DocBlock[];
export declare function extractDocOutline(markdown: string): DocOutlineItem[];
export declare function serializeMarkdownBlocks(blocks: readonly DocBlock[]): string;
export declare function splitHighlightSegments(text: string, comments: readonly Pick<DocComment, 'id' | 'quote' | 'status'>[]): HighlightSegment[];
export declare function renderDocHtmlExport(title: string, content: string): string;
export declare function buildAiFeedbackPrompt(input: {
    docId: string;
    title: string;
    kind?: 'doc' | 'sheet' | 'board';
    tabId?: string;
    anchorRef?: string;
    commentId?: string;
    quote?: string;
    userMessage: string;
}): string;
