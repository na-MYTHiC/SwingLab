import type { ReactNode } from 'react';
import { useStore } from '../store.js';

export const Chevron = () => (
  <svg className="chev" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
);

/** The file picker, dressed as whatever it needs to be. */
export function AddFiles({ className, children, folder = false }: { className: string; children: ReactNode; folder?: boolean }) {
  const { addFiles } = useStore();
  return (
    <label className={className}>
      <input
        type="file" className="sr-only" multiple
        {...(folder ? { webkitdirectory: '', directory: '' } : { accept: '.csv,.tsv,.txt,.json' })}
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = '';
          if (files.length > 0) void addFiles(files);
        }}
      />
      {children}
    </label>
  );
}

type Kind = 'good' | 'caution' | 'bad' | 'plain';
/** A verdict is a word and a shape first; the colour only agrees with them. */
export function Verdict({ kind, children }: { kind: Kind; children: ReactNode }) {
  return (
    <span className={`verdict ${kind === 'plain' ? 'muted' : kind}`}>
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
        {kind === 'good' && <circle cx="8" cy="8" r="6.5" fill="currentColor" stroke="none" />}
        {kind === 'caution' && <><circle cx="8" cy="8" r="6" /><path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor" stroke="none" /></>}
        {kind === 'bad' && <path d="M3.5 3.5l9 9m0-9l-9 9" />}
        {kind === 'plain' && <path d="M3 8h10" />}
      </svg>
      {children}
    </span>
  );
}
