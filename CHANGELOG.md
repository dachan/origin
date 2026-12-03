# Changelog

## 0.1.14

- Find: Enter and Shift+Enter show which match is current again. The selection moved, but the orange highlight for the current match was drawn under the yellow one for every match, so after the first press nothing looked current.
- The README is written for people using Origin and plays a demo video of the app.

## 0.1.13

- Icons share one size and stroke weight. Before, their strokes ranged from about 1px to 1.6px and some looked larger than others; now every icon is 16px with a 1.5px stroke, and every icon button is 24px. The command input and passthrough bars are 2px taller as a result.
- `npm run lint` passes. The Electron Forge packages are no longer reported as unresolved, since TypeScript already checks those imports, and the Forge config drops `loggerPort`, an option Forge 8 no longer reads.

## 0.1.12

- Enter on an empty input no longer runs what Tab completion left on the shell's line. Before, Tab-completing `git che`, clearing the input and pressing Enter ran `git checkout`. Clicking a directory link no longer adds `cd …` to that leftover text either.
- Full-screen apps are detected from the terminal's own screen switch, so the command input no longer shows over `vim` or `less` when their escape sequence arrives split across two chunks of output or uses an older variant. A shell that exits inside a full-screen app no longer leaves the alternate screen on.
- Switching to passthrough mode, or opening a full-screen app, at a password prompt ends the masked input instead of hiding it until you come back.
- Commands typed while the shell restarts stay in the input instead of being lost.
- 1Password: Escape while waiting for approval in the picker stops the fill, and closing the picker cancels it, so a late approval no longer types the password. A picker or offer from a prompt you just left no longer reappears at the next one. Opening the picker replaces the "Press Enter to fill" offer, and if the remembered item has been forgotten since it was offered, Enter opens the picker instead of doing nothing.
- The palette hides Clear History while you're starring a command.

## 0.1.11

- Switch to the masked password input only when the line the cursor is on ends in a password prompt. Before, any output mentioning "password" did it, such as `echo "password: …"`, a log line, or a file viewed in `less`. Prompts inside full-screen apps and passthrough mode are left alone, since those take keystrokes directly.
- Tab completion fills the input. Origin used to send the command to the shell for completion but keep the input unchanged, so Enter ran the uncompleted text. Multi-line input is no longer sent on Tab, since its first line would run.
- Up and Down walk command history one entry per press. Before, each step took two presses because the cursor had to be at the very start. Inside a multi-line command they still move between its lines.
- Keys keep working after the palette or Find bar closes. In `vim` or `less` the terminal gets focus back, so keys no longer go nowhere until you click. At a password prompt the masked input gets it back. In the palette, Escape and the arrow keys work after clicking a button or cancelling the star form. Escape closes the Find bar after clicking one of its buttons.

## 0.1.10

Security fixes from a review of the app.

- 1Password fills need a keypress. At a prompt with a remembered item, the input reads "Press Enter to fill … from 1Password"; Enter fills it, typing enters a password yourself. Before, Origin filled automatically, so any program or server could print a fake prompt and receive the password. One-off `ssh host "sudo …"` prompts now take the host from the command Origin ran rather than from screen text.
- The window can no longer navigate away from Origin, for example when a file is dropped on it. Any other page would have had the app's access to the shell and to 1Password fills. Only the app's own page can call the main process.
- Web links in terminal output open in the default browser instead of an Origin window, and the window's renderer is now sandboxed with a strict Content-Security-Policy.
- Clicking a link to an executable, script, installer, or link file shows it in Finder instead of running it.
- Input sent while a program reads a secret with echo off (a password prompt Origin didn't recognize) is kept out of history.
- Upgrade Electron to 44.9.3 for its security fixes, and apply non-breaking fixes for build-tool advisories.
- Packaged builds load app code only from the app archive, hide DevTools, and refuse to start with Chromium remote-debugging switches.
- 1Password item and field IDs from the window are validated before reaching the 1Password CLI.

## 0.1.9

- Fill the right password from 1Password items that hold several. Origin used to always read an item's main `password` field, so an item like a server's account login with separate root and user passwords filled the wrong one. After you pick an item with more than one password field, Origin asks which, preselecting the field labelled with the prompt's user (`[sudo] password for david:` → `david`), and remembers the item and field.
- Open the 1Password picker on its own at a password prompt with nothing remembered, instead of waiting for Cmd+\. Escape closes it to type the password yourself.
- Remember one-off `ssh host "sudo …"` prompts per ssh host. They used to be keyed by the local shell prompt's user@host, so every server reached from the same Mac shared one remembered item.

## 0.1.8

- Fill password prompts from 1Password. At a prompt ending in `password:` or `passphrase:`, Origin fills the 1Password item remembered for that prompt after Touch ID and shows a toast naming it; typing, Escape, or Ctrl+C cancels it. With nothing remembered, the masked input shows as before, and Cmd+\ (or the key button) opens a picker to choose a Login, Password, or Server item, which Origin then remembers. Items are remembered per prompt and user@host, so the same sudo prompt on different servers can use different items. Origin won't fill the same prompt again within 30 seconds, so a rejected password isn't retried. The main process reads the password with the 1Password CLI and types it straight into the shell; it never reaches the window or history.

## 0.1.7

- Start zsh as a login shell and load the user's `~/.zprofile`, so tools on Homebrew's PATH (such as the 1Password CLI `op`) are found when Origin is opened from the Dock or Finder.

## 0.1.6

- Point the package `main` entry at `.webpack/main/index.cjs`, which Electron Forge 8's webpack plugin requires. Without it `npm start` fails to launch.
- Update the packaging hook that copies node-pty to the single-argument signature of @electron/packager 20, so `npm run package` works again.
- Add `AGENTS.md` and a `CLAUDE.md` stub with the project context.

## 0.1.5

- Copy from the Edit menu and Cmd+C copies the command-input selection when there is one, and the terminal selection otherwise.
- Insert a blank line before each prompt after the first, for zsh and bash, while still loading the user's own shell config.
- Keep file and directory hover cards offset from the pointer and inside the window.
- Remove the product demo page, recording script, and media.
- Upgrade Electron Forge to 8 and bump Electron, ESLint, and related tooling.
