import { z } from 'zod';
import type { DocComment } from './doc-schema.js';
export declare const BOARD_MAX_NODES = 160;
export declare const BOARD_MAX_EDGES = 320;
export declare const BOARD_TITLE_MAX = 160;
export declare const BOARD_TEXT_MAX = 2000;
export declare const BOARD_GRID_SIZE = 20;
export declare const boardNodeTypeSchema: z.ZodEnum<{
    text: "text";
    frame: "frame";
    sticky: "sticky";
    card: "card";
    diamond: "diamond";
}>;
export type BoardNodeType = z.infer<typeof boardNodeTypeSchema>;
export declare const boardColorSchema: z.ZodEnum<{
    green: "green";
    amber: "amber";
    blue: "blue";
    neutral: "neutral";
    purple: "purple";
    rose: "rose";
}>;
export type BoardColor = z.infer<typeof boardColorSchema>;
export declare const boardEdgeStyleSchema: z.ZodEnum<{
    solid: "solid";
    dashed: "dashed";
}>;
export type BoardEdgeStyle = z.infer<typeof boardEdgeStyleSchema>;
export declare const boardEdgeCurveSchema: z.ZodEnum<{
    bezier: "bezier";
    ortho: "ortho";
    straight: "straight";
}>;
export type BoardEdgeCurve = z.infer<typeof boardEdgeCurveSchema>;
export declare const boardAutoLayoutSchema: z.ZodEnum<{
    none: "none";
    grid: "grid";
    lr: "lr";
    tb: "tb";
}>;
export type BoardAutoLayoutMode = z.infer<typeof boardAutoLayoutSchema>;
export declare const boardNodeSchema: z.ZodObject<{
    id: z.ZodString;
    type: z.ZodEnum<{
        text: "text";
        frame: "frame";
        sticky: "sticky";
        card: "card";
        diamond: "diamond";
    }>;
    x: z.ZodNumber;
    y: z.ZodNumber;
    width: z.ZodNumber;
    height: z.ZodNumber;
    title: z.ZodString;
    body: z.ZodOptional<z.ZodString>;
    color: z.ZodOptional<z.ZodEnum<{
        green: "green";
        amber: "amber";
        blue: "blue";
        neutral: "neutral";
        purple: "purple";
        rose: "rose";
    }>>;
    parentFrameId: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export type BoardNode = z.infer<typeof boardNodeSchema>;
export declare const boardEdgeSchema: z.ZodObject<{
    id: z.ZodString;
    from: z.ZodString;
    to: z.ZodString;
    label: z.ZodOptional<z.ZodString>;
    style: z.ZodOptional<z.ZodEnum<{
        solid: "solid";
        dashed: "dashed";
    }>>;
    curve: z.ZodOptional<z.ZodEnum<{
        bezier: "bezier";
        ortho: "ortho";
        straight: "straight";
    }>>;
}, z.core.$strict>;
export type BoardEdge = z.infer<typeof boardEdgeSchema>;
export declare const boardDataSchema: z.ZodObject<{
    version: z.ZodLiteral<1>;
    nodes: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        type: z.ZodEnum<{
            text: "text";
            frame: "frame";
            sticky: "sticky";
            card: "card";
            diamond: "diamond";
        }>;
        x: z.ZodNumber;
        y: z.ZodNumber;
        width: z.ZodNumber;
        height: z.ZodNumber;
        title: z.ZodString;
        body: z.ZodOptional<z.ZodString>;
        color: z.ZodOptional<z.ZodEnum<{
            green: "green";
            amber: "amber";
            blue: "blue";
            neutral: "neutral";
            purple: "purple";
            rose: "rose";
        }>>;
        parentFrameId: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    edges: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        from: z.ZodString;
        to: z.ZodString;
        label: z.ZodOptional<z.ZodString>;
        style: z.ZodOptional<z.ZodEnum<{
            solid: "solid";
            dashed: "dashed";
        }>>;
        curve: z.ZodOptional<z.ZodEnum<{
            bezier: "bezier";
            ortho: "ortho";
            straight: "straight";
        }>>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type BoardData = z.infer<typeof boardDataSchema>;
export interface BoardUpsertNodeInput {
    id?: string;
    type?: BoardNodeType;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    title: string;
    body?: string;
    color?: BoardColor;
    parentFrameId?: string | null;
}
export interface BoardUpsertEdgeInput {
    id?: string;
    from: string;
    to: string;
    label?: string;
    style?: BoardEdgeStyle;
    curve?: BoardEdgeCurve;
}
export interface BoardPatch {
    upsertNodes?: BoardUpsertNodeInput[];
    removeNodeIds?: string[];
    upsertEdges?: BoardUpsertEdgeInput[];
    removeEdgeIds?: string[];
    autoLayout?: BoardAutoLayoutMode;
}
export interface BoardSeed {
    nodes?: BoardUpsertNodeInput[];
    edges?: BoardUpsertEdgeInput[];
    mermaid?: string;
    autoLayout?: BoardAutoLayoutMode;
}
export declare function normalizeBoardData(raw: BoardData): BoardData;
export declare function defaultNodeSize(type: BoardNodeType, title?: string, body?: string): {
    width: number;
    height: number;
};
export declare function createStarterBoard(): BoardData;
export declare function createDefaultBoard(seed?: BoardSeed): BoardData;
export declare function serializeBoardContent(board: BoardData): string;
export declare function parseBoardContent(raw: string): BoardData;
export declare function layoutBoard(board: BoardData, mode: 'lr' | 'tb' | 'grid'): BoardData;
export declare function applyBoardPatch(board: BoardData, patch: BoardPatch): BoardData;
export declare function formatBoardNodeRef(nodeId: string): string;
export declare function formatBoardEdgeRef(edgeId: string): string;
export declare function boardMatchesComment(target: {
    kind: 'node' | 'edge';
    id: string;
    title?: string;
}, comment: Pick<DocComment, 'anchor' | 'quote' | 'status'>): boolean;
export declare function parseMermaidToBoard(code: string): BoardData;
export declare function boardToMermaid(board: BoardData, direction?: 'LR' | 'TD'): string;
export declare function boardEdgeEndpoints(a: Pick<BoardNode, 'x' | 'y' | 'width' | 'height'>, b: Pick<BoardNode, 'x' | 'y' | 'width' | 'height'>): {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    horizontal: boolean;
};
export declare function boardEdgePath(a: Pick<BoardNode, 'x' | 'y' | 'width' | 'height'>, b: Pick<BoardNode, 'x' | 'y' | 'width' | 'height'>, curve?: BoardEdgeCurve): {
    d: string;
    mx: number;
    my: number;
};
export declare function boardToSvg(board: BoardData, options?: {
    title?: string;
}): string;
export declare function boardToMarkdownSummary(board: BoardData): string;
