import { useEffect, useRef, useState } from 'react';
import { mount, PeleError } from 'pele';

/** Renders Mermaid source with pele (https://pele.run). Colors come from the --pele-* CSS variables. */
function Pele({ code, big = false }: { code: string; big?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!ref.current) return;
    setError(null);
    const m = mount(ref.current, code.trim(), {
      zoom: big ? { always: true, controls: true } : 'auto',
      onError: setError,
    });
    return () => m.destroy();
  }, [code, big]);

  return (
    <>
      <div ref={ref} className={big ? 'diagram-big' : undefined} />
      {error != null && <DiagramError error={error} code={code} />}
    </>
  );
}

function DiagramError({ error, code }: { error: unknown; code: string }) {
  const msg =
    error instanceof PeleError
      ? `${error.message}${error.line ? ` (line ${error.line}:${error.column})` : ''}`
      : error instanceof Error
        ? error.message
        : String(error);
  return (
    <div className="diagram-error">
      <strong>Diagram failed to render</strong>
      <pre>{msg}</pre>
      <details>
        <summary>source</summary>
        <pre>{code}</pre>
      </details>
    </div>
  );
}

export function Mermaid({ code }: { code: string }) {
  const [zoom, setZoom] = useState(false);
  return (
    <>
      <div className="diagram">
        <button className="diagram-expand" onClick={() => setZoom(true)} title="Open large">
          ⤢
        </button>
        <Pele code={code} />
      </div>
      {zoom && (
        <div className="lightbox" onClick={() => setZoom(false)}>
          <div className="lightbox-inner" onClick={(e) => e.stopPropagation()}>
            <button className="lightbox-close" onClick={() => setZoom(false)}>
              Close <kbd>esc</kbd>
            </button>
            <EscToClose onClose={() => setZoom(false)} />
            <Pele code={code} big />
          </div>
        </div>
      )}
    </>
  );
}

function EscToClose({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const fn = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [onClose]);
  return null;
}
