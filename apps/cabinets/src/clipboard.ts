// Guarded clipboard copy and shareable deep-link builder, shared across all
// three cabinets with zero cabinet-specific imports so single-cabinet Rollup
// tree-shaking stays completely isolated.

export interface CopyButtonOptions {
  button: HTMLButtonElement;
  getValue: () => string;
  status: HTMLElement;
  copiedText: string;
  copiedStatus: string;
  unavailableText: string;
  unavailableStatus: string;
  isDead?: () => boolean;
}

/** Build a shareable `#<cabinet>?code=...` link against the current page URL. */
export function buildShareUrl(cabinet: string, code: string): string {
  const query = new URLSearchParams({ code }).toString();
  const hash = `#${cabinet}?${query}`;
  if (typeof window === 'undefined' || !window.location) return hash;
  try {
    const url = new URL(window.location.href);
    url.hash = hash;
    return url.toString();
  } catch {
    return `${window.location.href.split('#')[0] ?? ''}${hash}`;
  }
}

/** Wire a guarded clipboard write with button label and polite live-region status updates. */
export function bindCopyButton(opts: CopyButtonOptions): void {
  const reportUnavailable = () => {
    if (opts.isDead?.()) return;
    opts.button.textContent = opts.unavailableText;
    if (opts.status.textContent !== opts.unavailableStatus) {
      opts.status.textContent = opts.unavailableStatus;
    }
  };

  opts.button.addEventListener('click', () => {
    if (opts.isDead?.()) return;
    const value = opts.getValue();
    const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
    if (clip && typeof clip.writeText === 'function') {
      try {
        void Promise.resolve(clip.writeText(value)).then(
          () => {
            if (opts.isDead?.()) return;
            opts.button.textContent = opts.copiedText;
            if (opts.status.textContent !== opts.copiedStatus) {
              opts.status.textContent = opts.copiedStatus;
            }
          },
          () => {
            reportUnavailable();
          },
        );
      } catch {
        reportUnavailable();
      }
    } else {
      reportUnavailable();
    }
  });
}
