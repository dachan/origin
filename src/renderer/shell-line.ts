// Ctrl+U (kill-line). Tab completion types into the shell's line editor and
// leaves the completed text there, so anything that sends the shell a line
// clears it first; otherwise the leftover text is prepended to that line.
export const KILL_LINE = '\x15';

// Whether Tab completion has left text on the shell's input line. Only then
// does a blank Enter need clearing first: it can also answer a program like
// `read -n 1`, which would take Ctrl+U as its key.
let lineHasText = false;

export function noteCompletionTyped(): void {
  lineHasText = true;
}

// Sends a line for the shell to run, on a cleared input line.
export function writeShellLine(ptyId: string, line: string): void {
  lineHasText = false;
  window.electronAPI.ptyWrite(ptyId, KILL_LINE + line + '\n');
}

// Enter on an empty input: a blank line for whatever is reading.
export function writeBlankLine(ptyId: string): void {
  if (lineHasText) writeShellLine(ptyId, '');
  else window.electronAPI.ptyWrite(ptyId, '\n');
}
