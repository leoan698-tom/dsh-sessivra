import React, { useEffect, useLayoutEffect, useRef } from 'react';
import type { FitAddon } from '@xterm/addon-fit';
import type { IDisposable, ITheme, Terminal } from '@xterm/xterm';
import type { TerminalRawStreamState } from './terminal-store.js';

const TERMINAL_FONT_STACK = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Cascadia Mono", monospace';
const ANSI_KEYS = [
  'black',
  'red',
  'green',
  'yellow',
  'blue',
  'magenta',
  'cyan',
  'white',
  'brightBlack',
  'brightRed',
  'brightGreen',
  'brightYellow',
  'brightBlue',
  'brightMagenta',
  'brightCyan',
  'brightWhite',
] as const;
const SPECIAL_KEYS = ['foreground', 'background', 'cursor'] as const;
const FOCUS_REPORTS = new Set(['\x1b[I', '\x1b[O']);
const PROTOCOL_REPLY_RE = /^\x1b\[(?:\?[0-9;]*c|>[0-9;]*c|\??\d+;\d+R|0n)$/;

function colorChannels(color: string): number[] {
  if (color.startsWith('#')) {
    const hex = color.length === 4
      ? [color[1]! + color[1]!, color[2]! + color[2]!, color[3]! + color[3]!]
      : [color.slice(1, 3), color.slice(3, 5), color.slice(5, 7)];
    return hex.map(v => Number.parseInt(v, 16) || 0);
  }
  const matches = color.match(/[\d.]+/gu);
  return matches ? matches.map(Number) : [0, 0, 0, 1];
}

function luminance(color: string): number {
  const [r = 0, g = 0, b = 0] = colorChannels(color).slice(0, 3).map(channel => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function alphaCompositeWhite(color: string): string {
  const channels = colorChannels(color);
  const alpha = channels[3] ?? 1;
  if (alpha >= 1) return color;
  const rgb = [0, 1, 2].map(i => Math.round((channels[i] ?? 0) * alpha + 255 * (1 - alpha)));
  return `rgb(${rgb.join(', ')})`;
}

function opaqueColor(color: string, fallbackBackground: () => string): string {
  const channels = colorChannels(color);
  const alpha = channels[3] ?? 1;
  if (alpha >= 1) return color;
  const surface = colorChannels(fallbackBackground());
  const rgb = [0, 1, 2].map(index => Math.round((channels[index] ?? 0) * alpha + (surface[index] ?? 0) * (1 - alpha)));
  return `rgb(${rgb.join(', ')})`;
}

function resolveOpaqueBackground(node: HTMLElement): string {
  let cur: HTMLElement | null = node;
  while (cur) {
    const bg = getComputedStyle(cur).backgroundColor;
    if (bg) {
      const channels = colorChannels(bg);
      if ((channels[3] ?? 1) > 0) {
        return alphaCompositeWhite(bg);
      }
    }
    cur = cur.parentElement;
  }
  const bodyBg = getComputedStyle(document.body).backgroundColor;
  if (bodyBg && (colorChannels(bodyBg)[3] ?? 1) > 0) return alphaCompositeWhite(bodyBg);
  return 'rgb(255, 255, 255)';
}

function colorIndex(value: string): number | undefined {
  return /^\d+$/u.test(value) && Number(value) < 256 ? Number(value) : undefined;
}

function oscColor(value: string): string | undefined {
  const rgb = /^rgb:([\da-f]{1,4})\/([\da-f]{1,4})\/([\da-f]{1,4})$/iu.exec(value);
  let channels: string[];
  if (rgb !== null) {
    channels = rgb.slice(1);
    if (!channels.every(channel => channel.length === channels[0]!.length)) return undefined;
  } else {
    if (!/^#(?:[\da-f]{3}){1,4}$/iu.test(value)) return undefined;
    const width = (value.length - 1) / 3;
    channels = [value.slice(1, width + 1), value.slice(width + 1, 2 * width + 1), value.slice(2 * width + 1)];
  }
  return `#${channels
    .map(channel => {
      const n = rgb === null
        ? Number.parseInt(channel.padEnd(2, '0').slice(0, 2), 16)
        : Math.round((Number.parseInt(channel, 16) * 255) / (16 ** channel.length - 1));
      return n.toString(16).padStart(2, '0');
    })
    .join('')}`;
}

/** Keep program OSC palette overrides separate from dynamic DSH defaults. */
export class TerminalTheme implements IDisposable {
  private defaults: ITheme = {};
  private readonly indexed = new Map<number, string>();
  private readonly special = new Map<(typeof SPECIAL_KEYS)[number], string>();
  private readonly subscriptions: IDisposable[];

  constructor(private readonly terminal: Terminal) {
    const observe = (code: number, change: (data: string) => void): IDisposable =>
      terminal.parser.registerOscHandler(code, data => {
        change(data);
        return false;
      });
    this.subscriptions = [
      observe(4, data => {
        const parts = data.split(';');
        for (let i = 0; i + 1 < parts.length; i += 2) {
          const index = colorIndex(parts[i]!);
          const color = oscColor(parts[i + 1]!);
          if (index !== undefined && color !== undefined) this.indexed.set(index, color);
        }
      }),
      observe(104, data => {
        if (data === '') this.indexed.clear();
        else {
          for (const part of data.split(';')) {
            const index = colorIndex(part);
            if (index !== undefined) this.indexed.delete(index);
          }
        }
        this.apply();
      }),
      ...SPECIAL_KEYS.flatMap((key, offset) => [
        observe(10 + offset, data => {
          for (const [i, part] of data.split(';').entries()) {
            const target = SPECIAL_KEYS[offset + i];
            const color = oscColor(part);
            if (target !== undefined && color !== undefined) this.special.set(target, color);
          }
        }),
        observe(110 + offset, () => {
          this.special.delete(key);
          this.apply();
        }),
      ]),
    ];
  }

  update(background: string, foreground: string): void {
    if (this.defaults.background === background && this.defaults.foreground === foreground) return;
    this.defaults = {
      background,
      foreground,
      cursor: foreground,
      cursorAccent: background,
      selectionBackground: foreground,
      selectionForeground: background,
      selectionInactiveBackground: foreground,
    };
    this.apply();
  }

  get cursor(): string {
    return this.special.get('cursor') ?? this.defaults.cursor ?? 'rgb(0, 0, 0)';
  }

  dispose(): void {
    for (const subscription of this.subscriptions) subscription.dispose();
  }

  private apply(): void {
    const theme: ITheme = { ...this.defaults, ...Object.fromEntries(this.special) };
    for (const [index, color] of this.indexed) {
      if (index < ANSI_KEYS.length) theme[ANSI_KEYS[index]!] = color;
      else (theme.extendedAnsi ??= [])[index - ANSI_KEYS.length] = color;
    }
    this.terminal.options.theme = theme;
  }
}

/** Contrast-aware DOM cursor observer ported from DSH native sidebar-terminal. */
export function observeTerminalCursor(terminal: Terminal, node: HTMLElement, preferredCursor: () => string): IDisposable {
  return terminal.onRender(() => {
    const cursor = node.querySelector<HTMLElement>('.xterm-cursor');
    if (cursor === null) return;
    cursor.classList.remove('xterm-cursor');
    let background: string;
    let foreground: string;
    try {
      const style = getComputedStyle(cursor);
      foreground = style.color;
      const scrollEl = node.querySelector<HTMLElement>('.xterm-scrollable-element');
      background = opaqueColor(style.backgroundColor, () =>
        scrollEl ? getComputedStyle(scrollEl).backgroundColor : resolveOpaqueBackground(node),
      );
    } finally {
      cursor.classList.add('xterm-cursor');
    }
    const preferred = opaqueColor(preferredCursor(), () => background);
    const backgroundLuminance = luminance(background);
    const preferredLuminance = luminance(preferred);
    const contrast = (Math.max(backgroundLuminance, preferredLuminance) + 0.05) / (Math.min(backgroundLuminance, preferredLuminance) + 0.05);
    const fill = contrast >= 3 ? preferred : backgroundLuminance > 0.179 ? '#000000' : '#ffffff';
    node.style.setProperty('--terminal-cursor', fill);
    node.style.setProperty('--terminal-cursor-accent', luminance(fill) > 0.179 ? '#000000' : '#ffffff');
    node.style.setProperty('--terminal-cursor-cell-background', background);
    node.style.setProperty('--terminal-cursor-cell-foreground', foreground);
  });
}

function readTerminalFontConfig(node: HTMLElement): { fontFamily: string; fontSize: number } {
  const rootStyle = getComputedStyle(document.documentElement);
  const customFamily = rootStyle.getPropertyValue('--dsh-font-family-terminal').trim();
  const rawFontSize = Number.parseFloat(getComputedStyle(node).fontSize);
  const fontSize = Number.isFinite(rawFontSize) && rawFontSize >= 10 && rawFontSize <= 28 ? rawFontSize : 13;
  const fontFamily = customFamily ? `${customFamily}, ${TERMINAL_FONT_STACK}` : TERMINAL_FONT_STACK;
  return { fontFamily, fontSize };
}

export function canUseNativeXterm(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const ua = `${window.navigator?.userAgent ?? ''} ${navigator.userAgent ?? ''}`;
  if (/jsdom|node\.js/i.test(ua)) return false;
  return typeof getComputedStyle === 'function';
}

export function NativeXtermScreen({
  termSessionId,
  active = true,
  isPty,
  writable,
  visible,
  rawStream,
  onWriteInput,
  onRunCommand,
  onResize,
}: {
  termSessionId: string;
  active?: boolean;
  isPty: boolean;
  writable: boolean;
  visible: boolean;
  rawStream?: TerminalRawStreamState;
  onWriteInput: (data: string) => void;
  onRunCommand: (command: string) => void;
  onResize: (cols: number, rows: number) => void;
}) {
  const elementRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | undefined>(undefined);
  const fitRef = useRef<FitAddon | undefined>(undefined);
  const themeRef = useRef<TerminalTheme | undefined>(undefined);
  const lastSeqRef = useRef(0);
  const lastGenRef = useRef(0);
  const nonPtyBufRef = useRef('');
  const nonPtyHistoryRef = useRef<string[]>([]);
  const nonPtyHistoryIdxRef = useRef(-1);

  const currentRef = useRef({
    termSessionId,
    active,
    isPty,
    writable,
    visible,
    rawStream,
    onWriteInput,
    onRunCommand,
    onResize,
  });
  currentRef.current = {
    termSessionId,
    active,
    isPty,
    writable,
    visible,
    rawStream,
    onWriteInput,
    onRunCommand,
    onResize,
  };

  const flushRawToXterm = (xterm: Terminal, stream?: TerminalRawStreamState) => {
    if (!stream) return;
    const genChanged = stream.generation !== lastGenRef.current;
    if (genChanged) {
      xterm.reset();
      lastGenRef.current = stream.generation;
      lastSeqRef.current = 0;
    }
    if (stream.seq <= lastSeqRef.current) return;
    for (const chunk of stream.chunks) {
      if (chunk.seq > lastSeqRef.current && chunk.data) {
        xterm.write(chunk.data);
      }
    }
    lastSeqRef.current = stream.seq;
  };

  useLayoutEffect(() => {
    const node = elementRef.current;
    if (!node) return;
    let disposed = false;
    let cleanupFns: Array<() => void> = [];

    void Promise.all([
      import('@xterm/xterm'),
      import('@xterm/addon-fit'),
    ]).then(([xtermMod, fitMod]) => {
      if (disposed) return;
      const TerminalCtor = (xtermMod as { Terminal?: typeof Terminal; default?: { Terminal?: typeof Terminal } }).Terminal
        ?? (xtermMod as { default?: { Terminal?: typeof Terminal } }).default?.Terminal;
      const FitAddonCtor = (fitMod as { FitAddon?: typeof FitAddon; default?: { FitAddon?: typeof FitAddon } }).FitAddon
        ?? (fitMod as { default?: { FitAddon?: typeof FitAddon } }).default?.FitAddon;
      if (!TerminalCtor || !FitAddonCtor) return;

      const initialFont = readTerminalFontConfig(node);
      const xterm = new TerminalCtor({
        minimumContrastRatio: 4.5,
        cursorBlink: true,
        fontSize: initialFont.fontSize,
        fontFamily: initialFont.fontFamily,
        scrollback: 2000,
      });
      const addon = new FitAddonCtor();
      xterm.loadAddon(addon);
      xterm.open(node);
      const palette = new TerminalTheme(xterm);
      const cursor = observeTerminalCursor(xterm, node, () => palette.cursor);
      xterm.textarea?.setAttribute('aria-label', '终端命令输入');
      xterm.options.disableStdin = !currentRef.current.writable;

      terminalRef.current = xterm;
      fitRef.current = addon;
      themeRef.current = palette;
      lastSeqRef.current = 0;
      lastGenRef.current = 0;
      nonPtyBufRef.current = '';
      nonPtyHistoryIdxRef.current = -1;

      const fitScreen = () => {
        if (!currentRef.current.visible || node.clientWidth === 0 || node.clientHeight === 0) return;
        const dims = addon.proposeDimensions();
        if (!dims) return;
        const cols = Math.max(20, Math.min(500, dims.cols));
        const rows = Math.max(4, Math.min(200, dims.rows));
        if (cols !== xterm.cols || rows !== xterm.rows) {
          xterm.resize(cols, rows);
        }
        currentRef.current.onResize(cols, rows);
      };

      const syncThemeAndFonts = () => {
        const style = getComputedStyle(node);
        const bg = resolveOpaqueBackground(node);
        const fg = style.color || 'rgb(23, 25, 29)';
        palette.update(bg, fg);
        const font = readTerminalFontConfig(node);
        let fontChanged = false;
        if (xterm.options.fontFamily !== font.fontFamily) {
          xterm.options.fontFamily = font.fontFamily;
          fontChanged = true;
        }
        if (xterm.options.fontSize !== font.fontSize) {
          xterm.options.fontSize = font.fontSize;
          fontChanged = true;
        }
        if (fontChanged) fitScreen();
      };

      syncThemeAndFonts();
      fitScreen();
      flushRawToXterm(xterm, currentRef.current.rawStream);
      if (currentRef.current.visible && currentRef.current.writable) {
        xterm.focus();
      }

      const rafFit = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => {
        syncThemeAndFonts();
        fitScreen();
      }) : undefined;

      xterm.attachCustomKeyEventHandler(ev => {
        if (ev.type !== 'keydown') return true;
        if ((ev.ctrlKey || ev.metaKey) && !ev.altKey) {
          const lower = ev.key.toLowerCase();
          if (lower === 'c') {
            if (xterm.hasSelection()) {
              const selected = xterm.getSelection();
              if (selected) void navigator.clipboard?.writeText(selected).catch(() => undefined);
              xterm.clearSelection();
              return false;
            }
            return true;
          }
          if (lower === 'v') {
            return false;
          }
        }
        return true;
      });

      const inputDisp = xterm.onData(data => {
        if (!currentRef.current.writable) return;
        if (FOCUS_REPORTS.has(data) || PROTOCOL_REPLY_RE.test(data)) return;

        if (currentRef.current.isPty) {
          currentRef.current.onWriteInput(data);
          return;
        }

        if (data === '\x03') {
          nonPtyBufRef.current = '';
          nonPtyHistoryIdxRef.current = -1;
          xterm.write('^C\r\n');
          currentRef.current.onWriteInput('\x03');
          return;
        }
        if (data === '\x1b[A') {
          const hist = nonPtyHistoryRef.current;
          if (hist.length === 0) return;
          const nextIdx = Math.min(hist.length - 1, nonPtyHistoryIdxRef.current + 1);
          nonPtyHistoryIdxRef.current = nextIdx;
          const val = hist[nextIdx] ?? '';
          const prevLen = nonPtyBufRef.current.length;
          nonPtyBufRef.current = val;
          if (prevLen > 0) xterm.write('\b \b'.repeat(prevLen));
          xterm.write(val);
          return;
        }
        if (data === '\x1b[B') {
          const hist = nonPtyHistoryRef.current;
          const nextIdx = nonPtyHistoryIdxRef.current - 1;
          nonPtyHistoryIdxRef.current = nextIdx;
          const val = nextIdx >= 0 ? (hist[nextIdx] ?? '') : '';
          const prevLen = nonPtyBufRef.current.length;
          nonPtyBufRef.current = val;
          if (prevLen > 0) xterm.write('\b \b'.repeat(prevLen));
          if (val) xterm.write(val);
          return;
        }
        for (const ch of data) {
          if (ch === '\r' || ch === '\n') {
            const cmd = nonPtyBufRef.current;
            nonPtyBufRef.current = '';
            nonPtyHistoryIdxRef.current = -1;
            if (cmd.trim()) {
              nonPtyHistoryRef.current = [cmd, ...nonPtyHistoryRef.current.slice(0, 49)];
            }
            xterm.write('\r\n');
            currentRef.current.onRunCommand(cmd);
          } else if (ch === '\x7f' || ch === '\b') {
            if (nonPtyBufRef.current.length > 0) {
              nonPtyBufRef.current = nonPtyBufRef.current.slice(0, -1);
              xterm.write('\b \b');
            }
          } else if (ch >= ' ' || ch === '\t') {
            nonPtyBufRef.current += ch;
            xterm.write(ch);
          }
        }
      });

      let resizeRaf: number | undefined;
      const resizeObserver = typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => {
            if (typeof requestAnimationFrame !== 'function') {
              fitScreen();
              return;
            }
            if (resizeRaf !== undefined) return;
            resizeRaf = requestAnimationFrame(() => {
              resizeRaf = undefined;
              fitScreen();
            });
          })
        : undefined;
      resizeObserver?.observe(node);

      let themeRaf: number | undefined;
      const scheduleThemeSync = () => {
        if (themeRaf !== undefined) return;
        themeRaf = typeof requestAnimationFrame === 'function'
          ? requestAnimationFrame(() => {
              themeRaf = undefined;
              syncThemeAndFonts();
            })
          : undefined;
      };

      const mutationObserver = typeof MutationObserver === 'function'
        ? new MutationObserver(scheduleThemeSync)
        : undefined;
      mutationObserver?.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class', 'style', 'data-theme', 'data-color-scheme'],
      });
      mutationObserver?.observe(document.head, { childList: true, subtree: true });

      cleanupFns = [
        () => {
          if (rafFit !== undefined && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafFit);
          if (resizeRaf !== undefined && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(resizeRaf);
          if (themeRaf !== undefined && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(themeRaf);
          mutationObserver?.disconnect();
          resizeObserver?.disconnect();
          inputDisp.dispose();
          cursor.dispose();
          palette.dispose();
          xterm.dispose();
          terminalRef.current = undefined;
          fitRef.current = undefined;
          themeRef.current = undefined;
        },
      ];
    });

    return () => {
      disposed = true;
      for (const fn of cleanupFns) fn();
      cleanupFns = [];
    };
  }, [termSessionId]);

  useLayoutEffect(() => {
    const xterm = terminalRef.current;
    if (!xterm) return;
    xterm.options.disableStdin = !writable;
    if (visible && active && elementRef.current && elementRef.current.clientWidth > 0 && elementRef.current.clientHeight > 0 && fitRef.current) {
      const dims = fitRef.current.proposeDimensions();
      if (dims) {
        const cols = Math.max(20, Math.min(500, dims.cols));
        const rows = Math.max(4, Math.min(200, dims.rows));
        if (cols !== xterm.cols || rows !== xterm.rows) xterm.resize(cols, rows);
        currentRef.current.onResize(cols, rows);
      }
      xterm.refresh(0, Math.max(0, xterm.rows - 1));
    }
  }, [visible, writable, active]);

  useLayoutEffect(() => {
    const xterm = terminalRef.current;
    if (!xterm) return;
    flushRawToXterm(xterm, rawStream);
  }, [rawStream]);

  useEffect(() => {
    if (visible && active && writable) {
      terminalRef.current?.focus();
    }
  }, [visible, active, writable, termSessionId]);

  return (
    <div
      ref={elementRef}
      id={`sessivra-term-panel-${termSessionId}`}
      role="tabpanel"
      hidden={!active}
      className="sessivra-term-xterm-screen"
      aria-label="终端输出屏幕"
      onMouseDown={() => {
        if (writable) terminalRef.current?.focus();
      }}
    />
  );
}
