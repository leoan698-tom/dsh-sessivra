import React, { useEffect, useRef } from 'react';
import type * as PrimitivesTypes from '@deepseek-ai/dsh-client-ui-primitives';
import type {
  ButtonVariant,
  SegmentedTab,
  StateDotState,
  TagTone,
  TooltipSide,
} from '@deepseek-ai/dsh-client-ui-primitives';

type PrimitiveRecord = Record<string, unknown>;
let lib: PrimitiveRecord = {};

export function registerTerminalPrimitives(primitives: unknown): void {
  if (primitives && typeof primitives === 'object') {
    lib = primitives as PrimitiveRecord;
  }
}

export interface TermButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'md' | 'sm';
  icon?: React.ReactNode;
}

export const TermButton = React.forwardRef<HTMLButtonElement, TermButtonProps>(function TermButton(
  { variant = 'ghost', size = 'sm', icon, className, children, type = 'button', ...rest },
  ref,
) {
  const NativeButton = typeof lib.Button === 'function' ? (lib.Button as typeof PrimitivesTypes.Button) : undefined;
  if (NativeButton) {
    return (
      <NativeButton ref={ref} variant={variant} size={size} icon={icon} className={className} type={type} {...rest}>
        {children}
      </NativeButton>
    );
  }
  return (
    <button
      ref={ref}
      type={type}
      className={['sessivra-term-fb-btn', className].filter(Boolean).join(' ')}
      data-variant={variant}
      data-size={size}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
});

export interface TermTagProps {
  tone?: TagTone;
  className?: string;
  children?: React.ReactNode;
}

export function TermTag({ tone = 'outline', className, children }: TermTagProps) {
  const NativeTag = typeof lib.Tag === 'function' ? (lib.Tag as typeof PrimitivesTypes.Tag) : undefined;
  if (NativeTag) {
    return <NativeTag tone={tone} className={className}>{children}</NativeTag>;
  }
  return (
    <span className={['sessivra-term-fb-tag', className].filter(Boolean).join(' ')} data-tone={tone}>
      {children}
    </span>
  );
}

export interface TermPillProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
}

export function TermPill({ active, className, children, onClick, type = 'button', ...rest }: TermPillProps) {
  const NativePill = typeof lib.Pill === 'function' ? (lib.Pill as typeof PrimitivesTypes.Pill) : undefined;
  if (NativePill) {
    return (
      <NativePill active={active} className={className} onClick={onClick} type={type} {...rest}>
        {children}
      </NativePill>
    );
  }
  if (!onClick) {
    return (
      <span className={['sessivra-term-fb-pill', className].filter(Boolean).join(' ')} data-active={Boolean(active)}>
        {children}
      </span>
    );
  }
  return (
    <button
      type={type}
      className={['sessivra-term-fb-pill', className].filter(Boolean).join(' ')}
      data-active={Boolean(active)}
      onClick={onClick}
      {...rest}
    >
      {children}
    </button>
  );
}

export function TermStateDot({
  state,
  size = 10,
  className,
}: {
  state: StateDotState;
  size?: number;
  className?: string;
}) {
  const NativeStateDot = typeof lib.StateDot === 'function' ? (lib.StateDot as typeof PrimitivesTypes.StateDot) : undefined;
  if (NativeStateDot) {
    return <NativeStateDot state={state} size={size} className={className} />;
  }
  return (
    <span
      aria-hidden="true"
      className={['sessivra-term-fb-dot', className].filter(Boolean).join(' ')}
      data-state={state}
      style={{ width: size, height: size }}
    />
  );
}

export function TermSegmentedTabs<Value extends string>({
  items,
  value,
  onChange,
  label,
  className,
}: {
  items: readonly [SegmentedTab<Value>, ...SegmentedTab<Value>[]];
  value: Value;
  onChange: (value: Value) => void;
  label: string;
  className?: string;
}) {
  const NativeTabs = typeof lib.SegmentedTabs === 'function' ? (lib.SegmentedTabs as typeof PrimitivesTypes.SegmentedTabs) : undefined;
  if (NativeTabs) {
    return <NativeTabs items={items} value={value} onChange={onChange} label={label} className={className} />;
  }
  return (
    <div role="tablist" aria-label={label} className={['sessivra-term-fb-tabs', className].filter(Boolean).join(' ')}>
      {items.map(item => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            id={item.id}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={item.panelId}
            className="sessivra-term-fb-tab"
            data-selected={selected}
            onClick={() => onChange(item.value)}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

export function TermTooltip({
  label,
  side = 'bottom',
  children,
}: {
  label: string;
  side?: TooltipSide;
  children: React.ReactElement;
}) {
  const NativeTooltip = typeof lib.Tooltip === 'function' ? (lib.Tooltip as typeof PrimitivesTypes.Tooltip) : undefined;
  if (NativeTooltip) {
    return <NativeTooltip label={label} side={side} portal>{children}</NativeTooltip>;
  }
  return React.cloneElement(children, { title: label } as Record<string, unknown>);
}

export function TermIconButton({
  label,
  side = 'bottom',
  active = false,
  tone = 'default',
  className,
  children,
  onClick,
  ...rest
}: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'title'> & {
  label: string;
  side?: TooltipSide;
  active?: boolean;
  tone?: 'default' | 'warning' | 'danger' | 'info';
  children: React.ReactNode;
}) {
  return (
    <TermTooltip label={label} side={side}>
      <button
        type="button"
        aria-label={label}
        data-active={active}
        data-tone={tone}
        className={['sessivra-term-icon-btn', className].filter(Boolean).join(' ')}
        onClick={onClick}
        {...rest}
      >
        {children}
      </button>
    </TermTooltip>
  );
}

type SvgIconFn = (props: { size?: number }) => React.ReactElement;

function primitiveIcon(name: string, fallback: SvgIconFn): SvgIconFn {
  return ({ size = 15 }: { size?: number }) => {
    const NativeIcon = typeof lib[name] === 'function' ? (lib[name] as React.ComponentType<{ size?: number }>) : undefined;
    return NativeIcon ? <NativeIcon size={size} /> : fallback({ size });
  };
}

export const TermIcons = {
  terminal: ({ size = 15 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <rect x="1.5" y="2.5" width="13" height="11" rx="2" />
      <path d="m4.5 6 2.5 2-2.5 2M8.5 10.5h3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  plus: primitiveIcon('IconPlusOutlineRegular', ({ size = 15 }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M8 3.2v9.6M3.2 8h9.6" strokeLinecap="round" />
    </svg>
  )),
  chevronDown: primitiveIcon('IconChevronDownOutlineRegular', ({ size = 14 }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="m4.2 6.2 3.8 3.8 3.8-3.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )),
  settings: primitiveIcon('IconSettingsOutlineRegular', ({ size = 15 }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <circle cx="8" cy="8" r="2.2" />
      <path d="M8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.6 3.6l1 1M11.4 11.4l1 1M12.4 3.6l-1 1M4.6 11.4l-1 1" strokeLinecap="round" />
    </svg>
  )),
  fullscreen: primitiveIcon('IconFullscreenOutlineRegular', ({ size = 15 }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )),
  exitFullscreen: ({ size = 15 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M6 2.5V6H2.5M10 6h3.5M10 2.5V6M13.5 10H10v3.5M6 13.5V10H2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  collapseRight: ({ size = 15 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <rect x="2" y="2.5" width="12" height="11" rx="2" />
      <path d="M10 2.5v11M5 6l2 2-2 2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  lockOpen: ({ size = 15 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <rect x="3" y="7" width="10" height="6.5" rx="1.6" />
      <path d="M5.5 7V5.2a2.5 2.5 0 0 1 4.8-.9" strokeLinecap="round" />
    </svg>
  ),
  lockClosed: ({ size = 15 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <rect x="3" y="7" width="10" height="6.5" rx="1.6" />
      <path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7" strokeLinecap="round" />
    </svg>
  ),
  interrupt: ({ size = 15 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <circle cx="8" cy="8" r="5.5" />
      <rect x="6" y="6" width="4" height="4" rx="0.6" fill="currentColor" stroke="none" />
    </svg>
  ),
  doc: primitiveIcon('IconBrowseOutlineRegular', ({ size = 15 }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <rect x="2.5" y="1.8" width="11" height="12.4" rx="1.8" />
      <path d="M5 6h6M5 9.2h3.8" strokeLinecap="round" />
    </svg>
  )),
  activity: ({ size = 15 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M1.5 8.5h2.4l1.7-4.5 2.7 7.8 2-4.8 1.5 1.5h2.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  folder: ({ size = 15 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M1.8 4.2c0-.8.6-1.4 1.4-1.4h3l1.3 1.5h5.3c.8 0 1.4.6 1.4 1.4v6.1c0 .8-.6 1.4-1.4 1.4H3.2c-.8 0-1.4-.6-1.4-1.4V4.2Z" strokeLinejoin="round" />
    </svg>
  ),
  file: ({ size = 15 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M3.8 2.2h5.4l3 3v8.6a1 1 0 0 1-1 1H3.8a1 1 0 0 1-1-1V3.2a1 1 0 0 1 1-1Z" strokeLinejoin="round" />
      <path d="M9 2.3v3h3" strokeLinejoin="round" />
    </svg>
  ),
  symlink: ({ size = 15 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M3.8 2.2h5.4l3 3v8.6a1 1 0 0 1-1 1H3.8a1 1 0 0 1-1-1V3.2a1 1 0 0 1 1-1Z" strokeLinejoin="round" />
      <path d="M5.8 10.8c0-1.5 1-2.5 2.9-2.5h1.1M8.5 6.9l1.4 1.4-1.4 1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  arrowUp: ({ size = 14 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M8 13V3.5M4 7.2 8 3.2l4 4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  syncCwd: ({ size = 14 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <circle cx="8" cy="8" r="4.5" />
      <path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2" strokeLinecap="round" />
    </svg>
  ),
  refresh: ({ size = 14 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M13 6.8A5.2 5.2 0 0 0 3.3 5.5M3 9.2a5.2 5.2 0 0 0 9.7 1.3" strokeLinecap="round" />
      <path d="M13.2 3.5v3.4h-3.4M2.8 12.5V9.1h3.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  folderPlus: ({ size = 14 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M1.8 4.4c0-.7.6-1.3 1.3-1.3h2.8l1.2 1.4h5.8c.7 0 1.3.6 1.3 1.3v6c0 .7-.6 1.3-1.3 1.3H3.1c-.7 0-1.3-.6-1.3-1.3V4.4Z" strokeLinejoin="round" />
      <path d="M8 6.8v3.8M6.1 8.7h3.8" strokeLinecap="round" />
    </svg>
  ),
  filePlus: ({ size = 14 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M3.5 2.2h6l3 3v8.6a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1V3.2a1 1 0 0 1 1-1Z" strokeLinejoin="round" />
      <path d="M8 7v4M6 9h4" strokeLinecap="round" />
    </svg>
  ),
  upload: ({ size = 14 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M8 10.5V3M4.8 6 8 2.8 11.2 6M2.8 11.5v1.3c0 .6.4 1 1 1h8.4c.6 0 1-.4 1-1v-1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  download: ({ size = 14 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M8 2.8v7.5M4.8 7.5 8 10.7l3.2-3.2M2.8 11.5v1.3c0 .6.4 1 1 1h8.4c.6 0 1-.4 1-1v-1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  edit: ({ size = 14 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M10.8 2.6 13.4 5.2 5.4 13.2H2.8v-2.6l8-8Z" strokeLinejoin="round" />
    </svg>
  ),
  trash: ({ size = 14 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M2.8 4.2h10.4M6 2.5h4M5 4.2l.5 8.8c0 .5.4.9.9.9h3.2c.5 0 .9-.4.9-.9l.5-8.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  terminalInsert: ({ size = 14 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="m3.2 5 3 3-3 3M7.5 11h5.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  closeX: ({ size = 14 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
    </svg>
  ),
  alert: ({ size = 14 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M8 2.3 14.2 13a.8.8 0 0 1-.7 1.2H2.5a.8.8 0 0 1-.7-1.2L8 2.3Z" strokeLinejoin="round" />
      <path d="M8 6.4v3.4" strokeLinecap="round" />
      <circle cx="8" cy="11.8" r="0.7" fill="currentColor" stroke="none" />
    </svg>
  ),
  check: ({ size = 14 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M3.2 8.4 6.5 11.7 12.8 4.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  server: ({ size = 14 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <rect x="2.3" y="2.5" width="11.4" height="4.4" rx="1" />
      <rect x="2.3" y="9.1" width="11.4" height="4.4" rx="1" />
      <circle cx="4.6" cy="4.7" r="0.65" fill="currentColor" stroke="none" />
      <circle cx="4.6" cy="11.3" r="0.65" fill="currentColor" stroke="none" />
    </svg>
  ),
  shield: ({ size = 14 }: { size?: number }) => (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M8 2 13 4v3.8c0 3.1-2.1 5.3-5 6.2-2.9-.9-5-3.1-5-6.2V4L8 2Z" strokeLinejoin="round" />
    </svg>
  ),
};

export function TermModal({
  open,
  onClose,
  title,
  description,
  children,
  statusBar,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  statusBar?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const NativeModal = typeof lib.Modal === 'function' ? (lib.Modal as typeof PrimitivesTypes.Modal) : undefined;
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || NativeModal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, NativeModal]);

  if (!open) return null;
  const modalInner = (
    <>
      <div className="sessivra-term-modal-head">
        <div className="sessivra-term-modal-head-text">
          <h2 className="sessivra-term-modal-title">{title}</h2>
          {description && <p className="sessivra-term-modal-desc">{description}</p>}
        </div>
        <button type="button" className="sessivra-term-modal-close" aria-label="关闭" onClick={onClose}>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M3 3L11 11M11 3L3 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div className="sessivra-term-modal-body">{children}</div>
      <div className="sessivra-term-modal-live" role="status" aria-live="polite" aria-atomic="true">
        {statusBar}
      </div>
      {footer && <div className="sessivra-term-modal-foot">{footer}</div>}
    </>
  );
  if (NativeModal) {
    return (
      <NativeModal open={open} onClose={onClose} title={title} headless className="sessivra-term-modal-dialog">
        {modalInner}
      </NativeModal>
    );
  }
  return (
    <div className="sessivra-term-fb-modal-mask" onClick={onClose} role="presentation">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="sessivra-term-modal-dialog sessivra-term-fb-modal"
        onClick={event => event.stopPropagation()}
      >
        {modalInner}
      </div>
    </div>
  );
}
