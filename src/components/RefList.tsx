import { useState } from 'react';
import { deckById, repoFor } from '../content';
import type { Ref } from '../types';

function encodePath(path: string) {
  return path.split('/').map(encodeURIComponent).join('/');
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
            const github = repo.github ?? (repo.path === '.' ? import.meta.env.CHECKOUT_GITHUB : undefined);
            const label = (
              <>
                {r.repo && r.repo !== deck.defaultRepo && <span className="ref-repo">{r.repo}:</span>}
                {r.path}
                {r.line ? `:${r.line}` : ''}
              </>
            );
            const href = github
              ? `https://github.com/${encodePath(github)}/blob/${encodePath(repo.branch || 'HEAD')}/${encodePath(r.path)}${r.line ? `#L${r.line}` : ''}`
              : undefined;
            return (
              <li key={i}>
                {href ? (
                  <a className="ref-path" href={href} target="_blank" rel="noopener noreferrer" title="Open on GitHub">
                    {label}
                  </a>
                ) : (
                  <span className="ref-path">{label}</span>
                )}
                {r.symbol && <code className="ref-symbol">{r.symbol}</code>}
                {r.note && <span className="ref-note">— {r.note}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
