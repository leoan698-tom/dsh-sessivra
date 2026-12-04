import React from 'react';
import type { ButtonVariant, SegmentedTab, StateDotState, TagTone, TooltipSide } from '@deepseek-ai/dsh-client-ui-primitives';
export declare function registerTerminalPrimitives(primitives: unknown): void;
export interface TermButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: ButtonVariant;
    size?: 'md' | 'sm';
    icon?: React.ReactNode;
}
export declare const TermButton: React.ForwardRefExoticComponent<TermButtonProps & React.RefAttributes<HTMLButtonElement>>;
export interface TermTagProps {
    tone?: TagTone;
    className?: string;
    children?: React.ReactNode;
}
export declare function TermTag({ tone, className, children }: TermTagProps): React.JSX.Element;
export interface TermPillProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    active?: boolean;
}
export declare function TermPill({ active, className, children, onClick, type, ...rest }: TermPillProps): React.JSX.Element;
export declare function TermStateDot({ state, size, className, }: {
    state: StateDotState;
    size?: number;
    className?: string;
}): React.JSX.Element;
export declare function TermSegmentedTabs<Value extends string>({ items, value, onChange, label, className, }: {
    items: readonly [SegmentedTab<Value>, ...SegmentedTab<Value>[]];
    value: Value;
    onChange: (value: Value) => void;
    label: string;
    className?: string;
}): React.JSX.Element;
export declare function TermTooltip({ label, side, children, }: {
    label: string;
    side?: TooltipSide;
    children: React.ReactElement;
}): React.JSX.Element;
export declare function TermIconButton({ label, side, active, tone, className, children, onClick, ...rest }: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'title'> & {
    label: string;
    side?: TooltipSide;
    active?: boolean;
    tone?: 'default' | 'warning' | 'danger' | 'info';
    children: React.ReactNode;
}): React.JSX.Element;
type SvgIconFn = (props: {
    size?: number;
}) => React.ReactElement;
export declare const TermIcons: {
    terminal: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    plus: SvgIconFn;
    chevronDown: SvgIconFn;
    settings: SvgIconFn;
    fullscreen: SvgIconFn;
    exitFullscreen: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    collapseRight: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    lockOpen: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    lockClosed: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    interrupt: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    doc: SvgIconFn;
    activity: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    folder: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    file: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    symlink: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    arrowUp: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    syncCwd: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    refresh: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    folderPlus: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    filePlus: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    upload: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    download: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    edit: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    trash: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    terminalInsert: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    closeX: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    alert: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    check: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    server: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
    shield: ({ size }: {
        size?: number;
    }) => React.JSX.Element;
};
export declare function TermModal({ open, onClose, title, description, children, statusBar, footer, }: {
    open: boolean;
    onClose: () => void;
    title: string;
    description?: string;
    children?: React.ReactNode;
    statusBar?: React.ReactNode;
    footer?: React.ReactNode;
}): React.JSX.Element | null;
export {};
