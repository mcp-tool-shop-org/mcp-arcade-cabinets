/** Accessible controls and lifecycle helpers shared by the browser cabinets. */
export function liveStatus(el: HTMLElement, name: string): void {
  el.setAttribute('aria-live', 'polite');
  el.setAttribute('role', 'status');
  el.setAttribute('aria-label', name);
}

export function chromeTarget(t: EventTarget | null): boolean {
  return t instanceof Element && Boolean(t.closest('input, select, button, label, textarea'));
}

const describedBy = (control: HTMLElement, id: string) => {
  const had = control.getAttribute('aria-describedby');
  control.setAttribute('aria-describedby', had ? `${had} ${id}` : id);
};

export const whatItIs = (control: HTMLElement, id: string, text: string) => {
  const what = document.createElement('span');
  what.className = 'offscreen';
  what.id = id;
  what.textContent = text;
  describedBy(control, id);
  return what;
};

export const whyDisabled = (control: HTMLElement, id: string, text: string) => {
  const why = document.createElement('span');
  why.className = 'muted why';
  why.id = id;
  why.textContent = text;
  describedBy(control, id);
  return { why, set: (on: boolean) => (why.hidden = !on) };
};

export const seatGroup = (...parts: (Node | null)[]) => {
  const box = document.createElement('span');
  box.className = 'seat-group';
  for (const part of parts) if (part) box.append(part);
  return box;
};

export const soundWords = (off: boolean) => (off ? 'sound: off' : 'sound: on');

export function statusWriter(inactive: () => boolean) {
  return (node: HTMLElement, text: string) => {
    if (!inactive() && node.textContent !== text) node.textContent = text;
  };
}

export function resumeAudio(
  current: () => AudioContext | null,
  inactive: () => boolean,
  report: (running: boolean) => void,
) {
  const ctx = current();
  if (inactive() || !ctx || ctx.state === 'running' || ctx.state === 'closed') return;
  const settled = (ok: boolean) => {
    if (!inactive() && current() === ctx && ctx.state !== 'closed') {
      report(ok && ctx.state === 'running');
    }
  };
  try {
    void Promise.resolve(ctx.resume()).then(
      () => settled(true),
      () => settled(false),
    );
  } catch {
    settled(false);
  }
}

/** Schedule after settlement so slow probes never overlap. Each mount owns its cancellation. */
export function watchVoice(options: {
  enabled: boolean;
  inactive: () => boolean;
  health: () => Promise<unknown>;
  ready: () => void;
  down: () => void;
  delay: () => number;
}) {
  let stopped = false;
  let timer: number | undefined;
  const active = () => !stopped && !options.inactive();
  const probe = async () => {
    if (!active()) return;
    let up = false;
    try {
      up = Boolean(await options.health());
    } catch {
      // A rejected health check follows the same recovery policy as a negative reply.
    }
    if (!active()) return;
    if (up) options.ready();
    else options.down();
    if (active()) timer = window.setTimeout(probe, options.delay());
  };
  if (options.enabled) void probe();
  return () => {
    stopped = true;
    window.clearTimeout(timer);
  };
}
