export type ExecutionStatusShape =
  | 'running'
  | 'waiting'
  | 'completed'
  | 'failed'
  | 'stopped'
  | 'skipped'
  | 'queued'
  | 'cancelling'
  | 'recorded'

export function SpinnerGlyph({ className }: { className?: string }): React.JSX.Element {
  return <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"
    strokeLinecap="round" aria-hidden="true" focusable="false">
    <circle cx="8" cy="8" r="5.2" opacity=".35" />
    <path d="M8 2.8A5.2 5.2 0 0 1 13.2 8" />
  </svg>
}

/** One status-shape grammar shared by tool rows, message receipts, Run history, and the execution console. */
export function ExecutionStatusGlyph({ status }: { status: string }): React.JSX.Element {
  switch (status) {
    case 'running':
    case 'cancelling':
      return <SpinnerGlyph />
    case 'waiting':
      return <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="5.2" /><path d="M6.4 5.5v5m3.2-5v5" /></svg>
    case 'completed':
      return <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="5.25" /><path d="m5.3 8.1 1.75 1.8 3.75-4" /></svg>
    case 'failed':
      return <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="5.2" /><path d="m6.2 6.2 3.6 3.6m0-3.6-3.6 3.6" /></svg>
    case 'stopped':
      return <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="5.2" /><rect x="5.4" y="5.4" width="5.2" height="5.2" rx=".8" fill="currentColor" stroke="none" /></svg>
    case 'skipped':
      return <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="5.2" /><path d="M5.25 8h5.5" /></svg>
    case 'queued':
      return <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="5.2" /><path d="M8 4.5V8l2.3 1.4" /></svg>
    default:
      return <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="5.2" /><path d="M8 7.5v3.2" /><circle cx="8" cy="5.15" r=".65" fill="currentColor" stroke="none" /></svg>
  }
}
