import type {
  ILinkProvider,
  ILink,
  Terminal,
  IBufferRange,
  IBufferLine,
} from '@xterm/xterm';
import type { ResolvedToken } from '../shared/types';
import { writeShellLine } from './shell-line';

// Tokens that look like ls -l metadata rather than filenames
const SKIP_PATTERNS = [
  /^[drwxsStT\-lbcpDL]{10,}$/, // permission strings like drwxr-xr-x
  /^\d{1,2}:\d{2}$/, // time like 14:30
  /^\d{4}-\d{2}-\d{2}$/, // date like 2024-01-15
  /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/i, // month names
  /^\d+$/, // pure numbers (sizes, link counts)
  /^total$/, // "total" line from ls -l
  /^->$/, // symlink arrow
  /^~[/$]?$/, // bare tilde or ~/ or ~$ (shell home shorthand, not a real path)
  /^[a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+:/, // user@host: shell prompt prefix
];

// ls -F / ls -G indicator suffixes appended to filenames
const LS_INDICATOR_SUFFIX = /[/*@|=]$/;

function stripIndicator(token: string): string {
  return token.replace(LS_INDICATOR_SUFFIX, '');
}

function shouldSkipToken(token: string): boolean {
  const cleaned = stripIndicator(token);
  if (cleaned.length === 0) return true;
  return SKIP_PATTERNS.some((re) => re.test(cleaned));
}

// Global flag to suppress tooltips (e.g. when context menu is open)
let tooltipsSuppressed = false;
export function suppressTooltips(suppressed: boolean): void {
  tooltipsSuppressed = suppressed;
}

export interface CwdHistoryEntry {
  line: number;
  cwd: string;
}

export class FileSystemLinkProvider implements ILinkProvider {
  private terminal: Terminal;
  private ptyIdRef: { current: string | null };
  private cwdHistoryRef: { current: CwdHistoryEntry[] };
  private handleContextMenu = (): void => {
    this.hideTooltip();
  };

  constructor(
    terminal: Terminal,
    ptyIdRef: { current: string | null },
    cwdHistoryRef: { current: CwdHistoryEntry[] }
  ) {
    this.terminal = terminal;
    this.ptyIdRef = ptyIdRef;
    this.cwdHistoryRef = cwdHistoryRef;
    window.addEventListener('contextmenu', this.handleContextMenu);
  }

  dispose(): void {
    window.removeEventListener('contextmenu', this.handleContextMenu);
    this.hideTooltip();
  }

  provideLinks(
    bufferLineNumber: number,
    callback: (links: ILink[] | undefined) => void
  ): void {
    const ptyId = this.ptyIdRef.current;
    if (!ptyId) {
      callback(undefined);
      return;
    }

    this.resolveLinks(ptyId, bufferLineNumber).then(callback).catch(() => {
      callback(undefined);
    });
  }

  private cwdForLine(bufferLineNumber: number): string | null {
    const history = this.cwdHistoryRef.current;
    // Entries are appended in ascending line order, so binary-search for the
    // last entry whose line is <= bufferLineNumber instead of scanning.
    let lo = 0;
    let hi = history.length - 1;
    let best: CwdHistoryEntry | null = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (history[mid].line <= bufferLineNumber) {
        best = history[mid];
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return best ? best.cwd : null;
  }

  private async resolveLinks(
    ptyId: string,
    bufferLineNumber: number
  ): Promise<ILink[] | undefined> {
    // Look up the CWD that was active when this line was produced
    let cwd = this.cwdForLine(bufferLineNumber);
    // Fall back to live CWD if no history entry covers this line
    if (!cwd) {
      cwd = await window.electronAPI.fsGetCwd(ptyId);
    }
    if (!cwd) return undefined;

    const line = this.terminal.buffer.active.getLine(bufferLineNumber - 1);
    const lineText = line ? line.translateToString(true) : null;
    if (!line || !lineText) return undefined;

    // Pass 1: tokenize preserving single-space filenames (e.g. "Stream Deck")
    // ls column output separates entries with 2+ spaces for alignment
    let tokenEntries: { token: string; startCol: number }[] = [];
    const regex = /\S+(?:\s(?!\s)\S+)*/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(lineText)) !== null) {
      const token = match[0];
      if (!shouldSkipToken(token)) {
        tokenEntries.push({ token, startCol: match.index });
      }
    }

    if (tokenEntries.length === 0) return undefined;

    // Strip ls indicator suffixes before resolving against the filesystem
    const cleanTokens = tokenEntries.map((e) => stripIndicator(e.token));
    let results = await window.electronAPI.fsResolveTokens(cwd, cleanTokens);

    // Pass 2: for unresolved multi-word tokens, split into individual words
    // and try again (handles single-space column gaps in ls output).
    // Entries that already resolved in pass 1 are kept as-is rather than
    // re-queried, since fsResolveTokens does a filesystem stat per token.
    const hasUnresolvedMultiWord = results.some(
      (r, i) => !r.type && cleanTokens[i].includes(' ')
    );
    if (hasUnresolvedMultiWord) {
      const expanded: { token: string; startCol: number }[] = [];
      const expandedResults: ResolvedToken[] = [];
      const toResolveIndices: number[] = [];
      for (let i = 0; i < tokenEntries.length; i++) {
        if (!results[i].type && tokenEntries[i].token.includes(' ')) {
          // Split this grouped token into individual words
          const wordRegex = /\S+/g;
          let wordMatch: RegExpExecArray | null;
          while ((wordMatch = wordRegex.exec(tokenEntries[i].token)) !== null) {
            const word = wordMatch[0];
            if (!shouldSkipToken(word)) {
              expanded.push({
                token: word,
                startCol: tokenEntries[i].startCol + wordMatch.index,
              });
              toResolveIndices.push(expanded.length - 1);
              expandedResults.push({ name: word, type: null });
            }
          }
        } else {
          expanded.push(tokenEntries[i]);
          expandedResults.push(results[i]);
        }
      }
      const wordsToResolve = toResolveIndices.map(
        (idx) => stripIndicator(expanded[idx].token)
      );
      if (wordsToResolve.length > 0) {
        const resolved = await window.electronAPI.fsResolveTokens(cwd, wordsToResolve);
        toResolveIndices.forEach((idx, j) => {
          expandedResults[idx] = resolved[j];
        });
      }
      tokenEntries = expanded;
      results = expandedResults;
    }

    const links: ILink[] = [];
    for (let i = 0; i < results.length; i++) {
      const { name } = results[i];
      let type = results[i].type;
      let isRemote = false;

      // Fallback: if local stat found nothing, check terminal cell colors.
      // ls --color encodes file type in ANSI color (e.g. blue = directory),
      // so this detects clickable entries in SSH/remote sessions.
      if (!type) {
        const colorType = this.getTokenColorType(line, tokenEntries[i].startCol, tokenEntries[i].token);
        if (colorType) {
          type = colorType;
          isRemote = true;
        }
      }

      if (!type) continue;

      const entry = tokenEntries[i];
      const range: IBufferRange = {
        start: { x: entry.startCol + 1, y: bufferLineNumber },
        end: { x: entry.startCol + entry.token.length, y: bufferLineNumber },
      };

      // For local files build an absolute path; for remote use the bare token
      // so the cd/open command is interpreted by the remote shell.
      const fullPath = isRemote ? name : cwd + '/' + name;

      links.push({
        range,
        text: name,
        decorations: { pointerCursor: true, underline: true },
        activate: (_event: MouseEvent) => {
          // Ignore right-click — let context menu handle it
          if (_event.button !== 0) return;
          if (type === 'directory') {
            const escaped = fullPath.replace(/'/g, "'\\''");
            writeShellLine(ptyId, `cd '${escaped}'`);
          } else if (!isRemote) {
            // Can only open files that exist locally
            window.electronAPI.fsOpenFile(fullPath);
          }
        },
        hover: (event: MouseEvent) => {
          if (isRemote) {
            // No local metadata available; show a simple action hint
            const action = type === 'directory' ? `cd ${name}` : name;
            this.showTooltip(event, action);
          } else {
            this.showMetadataTooltip(event, fullPath, type, name);
          }
        },
        leave: () => {
          this.hideTooltip();
        },
      });
    }

    return links.length > 0 ? links : undefined;
  }

  // Detect file type from the ANSI color of a token's first cell.
  // ls --color uses standard ANSI colors: blue = directory, cyan = symlink,
  // green = executable. Works for remote (SSH) sessions where local stat fails.
  //
  // xterm.js color mode bitmask values (from 0x03000000 & fg):
  //   0          = default (no color set)
  //   0x01000000 = P16  (standard ANSI 16-color palette)
  //   0x02000000 = P256 (256-color palette; indices 0-15 match ANSI)
  private getTokenColorType(line: IBufferLine, startCol: number, token: string): 'file' | 'directory' | null {
    // Reject tokens that look like shell prompt segments rather than filenames:
    // contains @ (user@host), contains : (host:path), ends with $ or # (prompt chars)
    if (/[@:]|[$#]\s*$/.test(token)) return null;

    const cell = line.getCell(startCol);
    if (!cell) return null;

    const colorMode = cell.getFgColorMode();
    // 0x01000000 = P16, 0x02000000 = P256
    const isP16  = colorMode === 0x01000000;
    const isP256 = colorMode === 0x02000000;
    if (!isP16 && !isP256) return null;

    const color = cell.getFgColor();
    // For P256, only the first 16 indices map to standard ANSI colors
    if (isP256 && color >= 16) return null;

    // Blue (4) or Bright Blue (12) → directory
    if (color === 4 || color === 12) return 'directory';
    // Cyan (6) or Bright Cyan (14) → symlink → navigate like a directory
    if (color === 6 || color === 14) return 'directory';
    // Green (2) or Bright Green (10) → executable file
    if (color === 2 || color === 10) return 'file';

    return null;
  }

  private tooltipEl: HTMLElement | null = null;
  private tooltipRequestId = 0;
  private tooltipX = 0;
  private tooltipY = 0;
  // xterm's link hover fires once, on enter. Track the pointer ourselves
  // so the card stays offset while the cursor moves across the link.
  private tooltipMoveHandler: ((event: MouseEvent) => void) | null = null;

  private formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  }

  private formatDate(iso: string): string {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, {
      year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  }

  private showMetadataTooltip(
    event: MouseEvent,
    fullPath: string,
    type: 'file' | 'directory',
    name: string
  ): void {
    if (tooltipsSuppressed) return;
    // Show immediate tooltip with action hint
    const action = type === 'directory' ? `cd ${name}` : `Open ${name}`;
    this.showTooltip(event, action);

    // Fetch metadata async and update tooltip
    const requestId = ++this.tooltipRequestId;
    window.electronAPI.fsStat(fullPath).then((stat) => {
      if (!stat || requestId !== this.tooltipRequestId || !this.tooltipEl) return;
      const lines = [action];
      if (type === 'file') lines.push(this.formatSize(stat.size));
      lines.push(`Created: ${this.formatDate(stat.created)}`);
      lines.push(`Modified: ${this.formatDate(stat.modified)}`);
      this.tooltipEl.replaceChildren(
        ...lines.map((l, i) => {
          const div = document.createElement('div');
          div.style.cssText = i === 0 ? 'margin-bottom:4px' : 'color:#565f89';
          div.textContent = l;
          return div;
        })
      );
      this.placeTooltip(this.tooltipEl);
    }).catch(() => { /* best-effort */ });
  }

  private showTooltip(event: MouseEvent, text: string): void {
    if (tooltipsSuppressed) return;
    this.hideTooltip();
    const el = document.createElement('div');
    el.className = 'xterm-hover';
    el.textContent = text;
    el.style.cssText = `
      position: fixed;
      background: #1e1e2e;
      color: #c0caf5;
      padding: var(--space-xs) var(--space-md);
      border-radius: var(--radius-sm);
      font-size: 13px;
      line-height: 1.5;
      font-family: 'SF Mono', 'Menlo', monospace;
      pointer-events: none;
      z-index: 10000;
      border: 1px solid #33467c;
      white-space: nowrap;
    `;
    document.body.appendChild(el);
    this.tooltipEl = el;
    this.followTooltip(event);
    this.tooltipMoveHandler = (moveEvent) => this.followTooltip(moveEvent);
    document.addEventListener('mousemove', this.tooltipMoveHandler);
  }

  private followTooltip(event: MouseEvent): void {
    this.tooltipX = event.clientX;
    this.tooltipY = event.clientY;
    if (this.tooltipEl) this.placeTooltip(this.tooltipEl);
  }

  // Keep the card off the pointer. The arrow extends down-right from the
  // hotspot, so the gap has to clear that, not just the hotspot. Flips
  // above or left when that would run off the window.
  private placeTooltip(el: HTMLElement): void {
    const offsetX = 20;
    const offsetY = 28;
    const margin = 8;
    const { width, height } = el.getBoundingClientRect();
    let left = this.tooltipX + offsetX;
    let top = this.tooltipY + offsetY;
    if (left + width > window.innerWidth - margin) {
      left = this.tooltipX - offsetX - width;
    }
    if (top + height > window.innerHeight - margin) {
      top = this.tooltipY - offsetY - height;
    }
    el.style.left = `${Math.max(margin, left)}px`;
    el.style.top = `${Math.max(margin, top)}px`;
  }

  private hideTooltip(): void {
    this.tooltipRequestId++;
    if (this.tooltipMoveHandler) {
      document.removeEventListener('mousemove', this.tooltipMoveHandler);
      this.tooltipMoveHandler = null;
    }
    if (this.tooltipEl) {
      this.tooltipEl.remove();
      this.tooltipEl = null;
    }
  }
}
