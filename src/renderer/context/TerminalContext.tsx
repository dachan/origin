import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
} from 'react';
import type { Terminal } from '@xterm/xterm';
import type { StickyCommand } from '../types/commands';
import type { CwdHistoryEntry } from '../terminal-file-link-provider';
import { cursorLine, isPasswordPrompt } from '../password-prompt';
import { writeShellLine } from '../shell-line';

interface TerminalContextValue {
  ptyId: string | null;
  terminalRef: React.MutableRefObject<Terminal | null>;
  cwdHistoryRef: React.MutableRefObject<CwdHistoryEntry[]>;
  // The last command run from the input or palette, not from passthrough.
  lastCommandRef: React.MutableRefObject<string | null>;
  history: string[];
  stickyCommands: StickyCommand[];
  isPaletteOpen: boolean;
  isSearchOpen: boolean;
  setIsSearchOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isRawMode: boolean;
  isPassthroughMode: boolean;
  togglePassthroughMode: () => void;
  isPasswordMode: boolean;
  setIsPasswordMode: (value: boolean) => void;
  historyIndex: number;
  executeCommand: (command: string) => void;
  clearTerminal: () => void;
  removeFromHistory: (command: string) => void;
  clearHistory: () => void;
  addStickyCommand: (label: string, command: string) => void;
  removeStickyCommand: (id: string) => void;
  reorderStickyCommands: (fromIndex: number, toIndex: number) => void;
  togglePalette: () => void;
  setHistoryIndex: (index: number) => void;
  filterHistory: (prefix: string) => string[];
  fontSize: number;
  setFontSize: (size: number) => void;
}

const TerminalContext = createContext<TerminalContextValue | null>(null);

// Cap the CWD-per-line history so it doesn't grow for the whole session.
const MAX_CWD_HISTORY = 500;

export const MIN_FONT_SIZE = 8;
export const MAX_FONT_SIZE = 32;
export const DEFAULT_FONT_SIZE = 13;

export function useTerminal(): TerminalContextValue {
  const ctx = useContext(TerminalContext);
  if (!ctx) throw new Error('useTerminal must be used within TerminalProvider');
  return ctx;
}

export const TerminalProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [ptyId, setPtyId] = useState<string | null>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const cwdHistoryRef = useRef<CwdHistoryEntry[]>([]);
  const lastCommandRef = useRef<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [stickyCommands, setStickyCommands] = useState<StickyCommand[]>([]);
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isRawMode, setIsRawMode] = useState(false);
  const [isPassthroughMode, setIsPassthroughMode] = useState(false);
  const [isPasswordMode, setIsPasswordMode] = useState(false);
  // Read by the PTY data handler, which shouldn't resubscribe on toggle.
  const isPassthroughRef = useRef(false);
  isPassthroughRef.current = isPassthroughMode;

  const [historyIndex, setHistoryIndex] = useState(-1);
  const [fontSize, setFontSizeState] = useState(() => {
    const saved = localStorage.getItem('terminal-font-size');
    return saved ? Number(saved) : DEFAULT_FONT_SIZE;
  });

  const setFontSize = useCallback((size: number) => {
    const clamped = Math.max(MIN_FONT_SIZE, Math.min(MAX_FONT_SIZE, size));
    setFontSizeState(clamped);
    localStorage.setItem('terminal-font-size', String(clamped));
  }, []);

  const spawnPty = useCallback(async () => {
    const term = terminalRef.current;
    const cols = term?.cols ?? 80;
    const rows = term?.rows ?? 24;
    const { id } = await window.electronAPI.ptySpawn(cols, rows);
    setPtyId(id);
  }, []);

  // Listen for menu-triggered passthrough toggle
  useEffect(() => {
    const unsub = window.electronAPI.onTogglePassthrough(() => {
      setIsPassthroughMode((prev) => !prev);
    });
    return unsub;
  }, []);

  // Initialize PTY and load persisted data
  useEffect(() => {
    let mounted = true;

    const init = async () => {
      // Load persisted data
      const [loadedHistory, loadedSticky] = await Promise.all([
        window.electronAPI.historyLoad(),
        window.electronAPI.stickyLoad(),
      ]);

      if (!mounted) return;
      setHistory(loadedHistory);
      setStickyCommands(loadedSticky);

      await spawnPty();
    };

    init();

    return () => {
      mounted = false;
    };
  }, []);

  // Raw mode follows xterm's own buffer: a full-screen app (vim, less, htop)
  // switches to the alternate screen with any of its escape sequences, even
  // one split across two chunks of output.
  useEffect(() => {
    const term = terminalRef.current;
    if (!term) return;
    const subscription = term.buffer.onBufferChange((buffer) => {
      setIsRawMode(buffer.type === 'alternate');
    });
    return () => subscription.dispose();
  }, []);

  // Full-screen apps and passthrough mode take keystrokes directly, so they
  // end the masked password input rather than hiding it until they're done.
  useEffect(() => {
    if (isRawMode || isPassthroughMode) setIsPasswordMode(false);
  }, [isRawMode, isPassthroughMode]);

  // Subscribe to PTY data and detect password prompts
  useEffect(() => {
    if (!ptyId) return;

    const unsubData = window.electronAPI.onPtyData(({ id, data }) => {
      if (id !== ptyId) return;

      // Detect a password prompt once xterm has drawn the data, from the
      // line the cursor sits on. Full-screen apps and passthrough mode take
      // keystrokes directly, so a prompt there needs no masked input.
      const term = terminalRef.current;
      if (term) {
        term.write(data, () => {
          if (term.buffer.active.type === 'alternate' || isPassthroughRef.current) return;
          if (isPasswordPrompt(cursorLine(term))) setIsPasswordMode(true);
        });
      }

    });

    const unsubExit = window.electronAPI.onPtyExit(({ id }) => {
      if (id === ptyId) {
        // Leave a full-screen app's alternate screen the shell died in, so
        // the message shows and raw mode ends with it.
        terminalRef.current?.write('\x1b[?1049l\r\n[Process exited — restarting shell...]\r\n');
        setIsPassthroughMode(false);
        setIsPasswordMode(false);
        // No shell until the new one is up, so input waits instead of going
        // to the dead one.
        setPtyId(null);
        spawnPty();
      }
    });

    return () => {
      unsubData();
      unsubExit();
    };
  }, [ptyId, spawnPty]);

  const executeCommand = useCallback(
    async (command: string) => {
      if (!ptyId) return;

      // A password prompt Origin didn't recognize is still waiting for
      // input: send what was typed, but keep it out of history. Checked
      // before writing, since the program restores echo once it reads.
      if (await window.electronAPI.ptyIsReadingSecret(ptyId)) {
        window.electronAPI.ptyWrite(ptyId, command + '\n');
        setHistoryIndex(-1);
        return;
      }

      // Snapshot current CWD and cursor line before writing to PTY
      const term = terminalRef.current;
      if (term) {
        const cursorLine =
          term.buffer.active.baseY + term.buffer.active.cursorY;
        window.electronAPI.fsGetCwd(ptyId).then((cwd) => {
          if (cwd) {
            const history = cwdHistoryRef.current;
            history.push({ line: cursorLine, cwd });
            if (history.length > MAX_CWD_HISTORY) {
              history.splice(0, history.length - MAX_CWD_HISTORY);
            }
          }
        }).catch(() => { /* CWD snapshot is best-effort */ });
      }

      // Send to PTY
      writeShellLine(ptyId, command);
      lastCommandRef.current = command;

      // Append to history
      window.electronAPI.historyAppend(command).catch(() => { /* best-effort */ });
      setHistory((prev) => {
        const filtered = prev.filter((c) => c !== command);
        return [...filtered, command];
      });

      setHistoryIndex(-1);
    },
    [ptyId]
  );

  const clearTerminal = useCallback(() => {
    if (!ptyId) return;
    writeShellLine(ptyId, 'clear');
  }, [ptyId]);

  const removeFromHistory = useCallback((command: string) => {
    window.electronAPI.historyRemove(command).catch(() => { /* best-effort */ });
    setHistory((prev) => prev.filter((c) => c !== command));
  }, []);

  const clearHistory = useCallback(() => {
    window.electronAPI.historyClear().catch(() => { /* best-effort */ });
    setHistory([]);
  }, []);

  const addStickyCommand = useCallback(
    async (label: string, command: string) => {
      const newCmd: StickyCommand = {
        id: `sticky-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        label,
        command,
        createdAt: Date.now(),
      };
      const updated = [newCmd, ...stickyCommands];
      setStickyCommands(updated);
      await window.electronAPI.stickySave(updated);
    },
    [stickyCommands]
  );

  const removeStickyCommand = useCallback(
    async (id: string) => {
      const updated = stickyCommands.filter((c) => c.id !== id);
      setStickyCommands(updated);
      await window.electronAPI.stickySave(updated);
    },
    [stickyCommands]
  );

  const reorderStickyCommands = useCallback(
    async (fromIndex: number, toIndex: number) => {
      const updated = [...stickyCommands];
      const [moved] = updated.splice(fromIndex, 1);
      updated.splice(toIndex, 0, moved);
      setStickyCommands(updated);
      await window.electronAPI.stickySave(updated);
    },
    [stickyCommands]
  );

  const togglePalette = useCallback(() => {
    setIsPaletteOpen((prev) => !prev);
  }, []);

  const togglePassthroughMode = useCallback(() => {
    setIsPassthroughMode((prev) => !prev);
  }, []);

  const filterHistory = useCallback(
    (prefix: string): string[] => {
      const lower = prefix.toLowerCase();
      const matches: string[] = [];
      for (let i = history.length - 1; i >= 0; i--) {
        if (
          history[i].toLowerCase().startsWith(lower) &&
          history[i] !== prefix
        ) {
          matches.push(history[i]);
          if (matches.length >= 10) break;
        }
      }
      return matches;
    },
    [history]
  );

  const value = useMemo(
    () => ({
      ptyId,
      terminalRef,
      cwdHistoryRef,
      lastCommandRef,
      history,
      stickyCommands,
      isPaletteOpen,
      isSearchOpen,
      setIsSearchOpen,
      isRawMode,
      isPassthroughMode,
      togglePassthroughMode,
      isPasswordMode,
      setIsPasswordMode,
      historyIndex,
      executeCommand,
      clearTerminal,
      removeFromHistory,
      clearHistory,
      addStickyCommand,
      removeStickyCommand,
      reorderStickyCommands,
      togglePalette,
      setHistoryIndex,
      filterHistory,
      fontSize,
      setFontSize,
    }),
    [
      ptyId,
      history,
      stickyCommands,
      isPaletteOpen,
      isSearchOpen,
      isRawMode,
      isPassthroughMode,
      isPasswordMode,
      historyIndex,
      fontSize,
      executeCommand,
      clearTerminal,
      removeFromHistory,
      clearHistory,
      addStickyCommand,
      removeStickyCommand,
      reorderStickyCommands,
      togglePalette,
      filterHistory,
      setFontSize,
    ]
  );

  return (
    <TerminalContext.Provider value={value}>
      {children}
    </TerminalContext.Provider>
  );
};
