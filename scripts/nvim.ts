import { execFile } from 'node:child_process';
import { existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

export const DEFAULT_SOCKET = '/tmp/flashcards-nvim.sock';

export function expandHome(p: string) {
  return p.replace(/^~(?=\/|$)/, homedir()).replace(/^\$HOME(?=\/|$)/, homedir());
}

function isSocket(p: string) {
  try {
    return statSync(p).isSocket();
  } catch {
    return false;
  }
}

/** Neovim's default per-instance servers live under stdpath('run'): $TMPDIR/nvim.$USER/<rand>/nvim.<pid>.0 */
function discoverSockets(): string[] {
  const roots = [join(tmpdir(), `nvim.${userInfo().username}`), join('/tmp', `nvim.${userInfo().username}`)];
  if (process.env.XDG_RUNTIME_DIR) roots.push(process.env.XDG_RUNTIME_DIR);
  const found = new Set<string>();
  for (const root of roots) {
    if (!existsSync(root)) continue;
    const walk = (dir: string, depth: number) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (/^nvim\.\d+\.0$/.test(name) && isSocket(p)) found.add(p);
        else if (depth < 2) {
          try {
            if (statSync(p).isDirectory()) walk(p, depth + 1);
          } catch {
            // ignore unreadable entries
          }
        }
      }
    };
    walk(root, 0);
  }
  return [...found];
}

async function alive(sock: string) {
  try {
    await run('nvim', ['--server', sock, '--remote-expr', '1'], { timeout: 1500 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Pick a Neovim to talk to, in order:
 * 1. $FLASHCARDS_NVIM
 * 2. /tmp/flashcards-nvim.sock (start one with `nvim --listen /tmp/flashcards-nvim.sock`)
 * 3. the only running Neovim, if exactly one is running
 */
export async function findServer(): Promise<{ sock: string; via: string } | { error: string }> {
  const explicit = process.env.FLASHCARDS_NVIM;
  if (explicit) {
    return (await alive(explicit)) ? { sock: explicit, via: '$FLASHCARDS_NVIM' } : { error: `${explicit} is not answering` };
  }
  if (isSocket(DEFAULT_SOCKET) && (await alive(DEFAULT_SOCKET))) return { sock: DEFAULT_SOCKET, via: DEFAULT_SOCKET };
  const live: string[] = [];
  for (const s of discoverSockets()) if (await alive(s)) live.push(s);
  if (live.length === 1) return { sock: live[0], via: 'the running nvim' };
  return {
    error: live.length ? `${live.length} nvim instances running; set one with --listen ${DEFAULT_SOCKET}` : 'no nvim found',
  };
}

async function waitForSocket(sock: string, ms: number) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 250))) {
    if (isSocket(sock) && (await alive(sock))) return true;
  }
  return false;
}

/**
 * Open a new terminal window running `nvim --listen DEFAULT_SOCKET [args]` (macOS only).
 * Uses Ghostty if it is installed, otherwise Terminal.app.
 */
export async function launchNvimWindow(cwd: string, args: string[] = []): Promise<{ ok: true } | { ok: false; error: string }> {
  if (process.platform !== 'darwin') return { ok: false, error: 'auto-launching nvim is only supported on macOS' };
  let nvim: string;
  try {
    nvim = (await run('which', ['nvim'])).stdout.trim();
  } catch {
    return { ok: false, error: 'nvim is not on PATH' };
  }
  // A socket file left by a crashed nvim makes --listen fail.
  if (existsSync(DEFAULT_SOCKET) && !(await alive(DEFAULT_SOCKET))) rmSync(DEFAULT_SOCKET, { force: true });
  const dir = existsSync(expandHome(cwd)) ? expandHome(cwd) : homedir();
  const argv = [nvim, '--listen', DEFAULT_SOCKET, ...args];
  try {
    if (existsSync('/Applications/Ghostty.app')) {
      await run('open', ['-na', 'Ghostty.app', '--args', `--working-directory=${dir}`, '-e', ...argv]);
    } else {
      const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
      const cmd = `cd ${q(dir)} && ${argv.map(q).join(' ')}`;
      await run('osascript', ['-e', `tell application "Terminal" to do script ${JSON.stringify(cmd)}`, '-e', 'tell application "Terminal" to activate']);
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: `could not open a terminal: ${e}` };
  }
}

export async function openInNvim(repoPath: string, path: string, line: number) {
  const file = join(expandHome(repoPath), path);
  if (!existsSync(file)) return { ok: false, error: `${file} does not exist` };
  let server = await findServer();
  if ('error' in server) {
    // No nvim to talk to (e.g. its window was closed): open a new one, then send it the file like any other.
    if (process.env.FLASHCARDS_NVIM || process.env.FLASHCARDS_NO_NVIM) return { ok: false, error: server.error };
    const res = await launchNvimWindow(repoPath);
    if (!res.ok) return res;
    if (!(await waitForSocket(DEFAULT_SOCKET, 10_000))) return { ok: false, error: 'the new nvim window did not start listening' };
    // Let startup plugins (dashboards, session restore) finish before moving the cursor.
    await new Promise((r) => setTimeout(r, 500));
    server = { sock: DEFAULT_SOCKET, via: 'a new nvim window' };
  }
  const escaped = file.replace(/([ \\|"'#%])/g, '\\$1');
  await run('nvim', ['--server', server.sock, '--remote-send', `<C-\\><C-N>:drop +${line} ${escaped}<CR>zz`], {
    timeout: 3000,
  });
  await focusNvim(server.sock);
  return { ok: true, via: server.via };
}

/**
 * Brings the terminal app running this nvim to the front (macOS). Walks up from the nvim
 * process to the first ancestor that is an .app bundle (e.g. Ghostty) and activates it.
 * Does nothing when nvim is not under an app, such as inside tmux.
 */
async function focusNvim(sock: string) {
  if (process.platform !== 'darwin') return;
  try {
    let pid = Number((await run('nvim', ['--server', sock, '--remote-expr', 'getpid()'], { timeout: 1500 })).stdout.trim());
    for (let i = 0; i < 12 && pid > 1; i++) {
      const [ppid, ...cmd] = (await run('ps', ['-o', 'ppid=,comm=', '-p', String(pid)])).stdout.trim().split(/\s+/);
      if (cmd.join(' ').includes('.app/Contents/MacOS/')) {
        await run('osascript', [
          '-l',
          'JavaScript',
          '-e',
          `ObjC.import("AppKit"); $.NSRunningApplication.runningApplicationWithProcessIdentifier(${pid}).activateWithOptions($.NSApplicationActivateAllWindows | $.NSApplicationActivateIgnoringOtherApps)`,
        ]);
        return;
      }
      pid = Number(ppid);
    }
  } catch {
    // Focusing is a nicety; the file is already open.
  }
}
