import { useState } from 'react';
import { deckById, repoFor } from '../content';
import type { Ref } from '../types';

function shellQuote(s: string) {
  return /^[\w./~$-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`;
}

export function nvimCommand(repoPath: string, ref: Ref) {
  const file = `${repoPath.replace(/\/$/, '')}/${ref.path}`;
  return ref.line ? `nvim +${ref.line} ${shellQuote(file)}` : `nvim ${shellQuote(file)}`;
}

let toastTimer: number | undefined;
function toast(msg: string) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el!.classList.remove('show'), 2600);
}

async function openRef(repoPath: string, ref: Ref) {
  try {
    const res = await fetch('/__open', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ repoPath, path: ref.path, line: ref.line ?? 1 }),
    });
    const body = (await res.json()) as { ok: boolean; via?: string; error?: string };
    if (body.ok) {
      toast('Opened in nvim');
      return;
    }
  } catch {
    // dev-server endpoint unavailable; fall back to the clipboard
  }
  const cmd = nvimCommand(repoPath, ref);
  await navigator.clipboard.writeText(cmd);
  toast(`Copied: ${cmd}`);
}

export function RefList({ deckId, refs }: { deckId: string; refs?: Ref[] }) {
  const deck = deckById(deckId);
  const [open, setOpen] = useState(true);
  if (!deck || !refs?.length) return null;
  return (
    <div className="refs">
      <button className="refs-toggle" onClick={() => setOpen(!open)}>
        {open ? '▾' : '▸'} Code ({refs.length})
      </button>
      {open && (
        <ul>
          {refs.map((r, i) => {
            const repo = repoFor(deck, r);
            if (!repo) return <li key={i} className="ref-bad">unknown repo "{r.repo}" for {r.path}</li>;
            const gh = repo.github
              ? `https://github.com/${repo.github}/blob/${repo.branch ?? 'master'}/${r.path}${r.line ? `#L${r.line}` : ''}`
              : undefined;
            return (
              <li key={i}>
                <button
                  className="ref-link"
                  title={`Open in nvim (or copy: ${nvimCommand(repo.path, r)})`}
                  onClick={() => openRef(repo.path, r)}
                >
                  {r.repo && r.repo !== deck.defaultRepo && <span className="ref-repo">{r.repo}:</span>}
                  {r.path}
                  {r.line ? `:${r.line}` : ''}
                </button>
                {r.symbol && <code className="ref-symbol">{r.symbol}</code>}
                {r.note && <span className="ref-note">— {r.note}</span>}
                {gh && (
                  <a className="ref-gh" href={gh} target="_blank" rel="noreferrer" title="Open on GitHub">
                    GH
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
