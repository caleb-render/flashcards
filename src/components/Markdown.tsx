import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useGlossaryMarkdown } from '../glossary';
import { Mermaid } from './Mermaid';

export function Markdown({ children, inline = false }: { children: string; inline?: boolean }) {
  const gloss = useGlossaryMarkdown();
  return (
    <div className={inline ? 'md md-inline' : 'md'}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={gloss.rehypePlugins}
        components={{
          ...gloss.components,
          a: ({ node: _n, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
          code: ({ node: _n, className, children, ...props }) => {
            if (className === 'language-mermaid') return <Mermaid code={String(children)} />;
            return (
              <code className={className} {...props}>
                {children}
              </code>
            );
          },
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
