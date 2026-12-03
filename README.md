# Origin

A terminal for macOS with a smarter command line. You type commands into a real text box with autocomplete from your history, click file names to open them, fill password prompts from 1Password and keep your most-used commands a keystroke away. Your own shell runs underneath, so everything you already use keeps working.

https://github.com/user-attachments/assets/db710504-4519-42ae-9cc0-4c2170a7eeeb

> **Early prototype.** Origin is in active development. Expect rough edges, and please report anything that breaks.

## Install

1. Download the latest `Origin-darwin-arm64-….zip` from [Releases](https://github.com/dachan/origin/releases/latest). Builds are for Macs with Apple silicon.
2. Unzip it and move **Origin** to your Applications folder.
3. The app isn't notarized yet, so the first time you open it, Control-click it and choose **Open**, or allow it under **System Settings › Privacy & Security**.

Origin starts your login shell (zsh or bash) with your usual config.

## The command line

Commands go into the input bar at the bottom of the window instead of straight into the terminal.

- **Autocomplete from your history.** Start typing and Origin suggests earlier commands that begin the same way. Press **Tab** to take a suggestion, or to run your shell's own Tab completion and get the result back in the input.
- **Multi-line commands.** **Shift+Enter** adds a line, and the input grows to fit.
- **History that follows you.** **Up** and **Down** walk through earlier commands. Origin keeps its own history and also reads your shell's (`~/.zsh_history` or `~/.bash_history`).
- **Quick edits.** **Shift+Backspace** deletes back to the previous space or `/`.

## Clickable files and folders

File and folder names in the output (from `ls`, for example) are links.

- Hover a name to see when it was created and changed, and a file's size.
- Click a **folder** to `cd` into it. Click a **file** to open it in its default app. Programs, scripts, installers and links are shown in Finder instead of being run.
- Web addresses open in your browser.
- Names from earlier output stay clickable after you change folders, and file names with spaces work.
- Over **SSH**, folders and files are recognised from `ls --color` output on the remote machine.

## Password prompts and 1Password

When a command asks for a password (`sudo`, `ssh`, `git` and others), the input switches to a masked password field. Passwords are never saved to your history, and neither is anything typed while a program has turned off echo to read a secret. If Origin mistakes other output for a password prompt, press **Escape** to get the normal input back.

If you use 1Password, Origin can fill the prompt for you:

- The first time, a picker opens so you can choose the item (and, for an item with several passwords, which one). Origin remembers your choice for that prompt and server.
- Next time, the input reads **Press Enter to fill … from 1Password**. Press **Enter** and approve with Touch ID, or just type the password yourself.
- Nothing is filled without that keypress, because any program could print text that looks like a password prompt.
- **Cmd+\\** (or the key button) opens the picker again, and **Escape** closes it.
- It works over SSH too, including one-off commands like `ssh host "sudo …"`.

Filling needs the [1Password CLI](https://developer.1password.com/docs/cli/get-started/) (`brew install 1password-cli`) with **Integrate with 1Password CLI** turned on in 1Password's settings. The password goes straight to the prompt; Origin never displays or stores it.

## Command palette

Press **Cmd+K** for your recent commands.

- Click the star on a command to keep it at the top of the palette, with a label of your choice.
- Type to filter by label or command, and press Enter to run one.
- Drag starred commands to reorder them, remove single commands from history or clear it all.

## Find

**Cmd+F** opens a find bar over the terminal. Every match is highlighted; **Enter** and **Shift+Enter** move between them and **Escape** closes the bar.

## Full-screen and interactive programs

- Programs that take over the screen, such as `vim`, `less` and `top`, get your keystrokes directly and the input bar steps aside.
- For interactive tools that don't, such as a Python or Node prompt, Claude Code or an SSH session, press **Cmd+E** (or the button at the right of the input) to send keystrokes straight to the terminal. Press it again to go back.

## Everything else

- Fast GPU-accelerated drawing and 10,000 lines of scrollback.
- A blank line between commands so output is easy to scan.
- A Tokyo Night colour theme.
- Font size with **Cmd+=**, **Cmd+-** and **Cmd+0**, remembered between sessions, along with the window's size and position.
- Right-click to copy the selection, search for it or clear the terminal, or to paste into the input.
- If your shell exits, Origin starts a new one.

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| **Enter** | Run the command |
| **Shift+Enter** | New line |
| **Tab** | Take the suggestion, or complete in your shell |
| **Up / Down** | Earlier and later commands |
| **Shift+Backspace** | Delete back to the previous space or `/` |
| **Escape twice** | Clear the terminal |
| **Cmd+C** | Copy the selection |
| **Ctrl+C** | Interrupt the running command |
| **Ctrl+D** | End of input |
| **Cmd+K** or **Cmd+Shift+P** | Command palette |
| **Cmd+F** | Find |
| **Cmd+E** | Send keystrokes straight to the terminal |
| **Cmd+\\** | Fill a password prompt from 1Password |
| **Cmd+=** / **Cmd+-** / **Cmd+0** | Larger, smaller or default text |

## Build from source

```bash
npm install
npm start          # run in development
npm run make       # build the app
```

Origin is built with Electron, React and xterm.js.

## License

MIT
