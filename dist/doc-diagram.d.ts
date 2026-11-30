export interface RenderedDiagram {
    kind: 'flowchart' | 'sequence';
    svg: string;
    nodeCount: number;
}
export declare function renderMermaidSvg(code: string): RenderedDiagram | null;
