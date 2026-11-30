// The numbered threads of the home page: one idea of the request, marked wherever it appears.
// A section that has threads is an element with data-threads-root. followThreads makes it follow
// the pointer and the keyboard: the thread under the pointer, or of a focused mark of the request,
// is the active one (data-active on the root). A click, Enter or Space on a mark of the request pins
// its thread until a second press.
// A mark inside an element whose data-hide lists its thread is plain text, and is not followed.

function shown(el: HTMLElement): boolean {
  const hidden = el.closest('[data-hide]')?.getAttribute('data-hide')?.split(' ') ?? [];
  return !hidden.includes(el.dataset.thread ?? '');
}

export function followThreads(root: HTMLElement): void {
  if (root.dataset.following) return;
  root.dataset.following = 'true';
  let pinned: string | null = null;

  const show = (n: string | null) => {
    const active = n ?? pinned;
    if (active === null) delete root.dataset.active;
    else root.dataset.active = active;
    for (const button of root.querySelectorAll<HTMLElement>('[data-thread-button]')) {
      button.setAttribute('aria-pressed', String(button.dataset.thread === pinned));
    }
  };
  // An idea is the number of an idea of the request, or a name, such as u-visitor for a URN.
  const threadOf = (target: EventTarget | null, selector: string): string | null => {
    const el = (target as HTMLElement | null)?.closest<HTMLElement>(selector);
    return el && shown(el) ? (el.dataset.thread ?? null) : null;
  };

  // The manifest only answers: hovering a word of it shows nothing. Its blocks light up when the
  // request or a URN on the left is hovered or focused.
  root.addEventListener('mouseover', (e) => show((e.target as HTMLElement | null)?.closest('.uf-diff') ? null : threadOf(e.target, '[data-thread]')));
  root.addEventListener('mouseleave', () => show(null));
  root.addEventListener('focusin', (e) => show(threadOf(e.target, '[data-thread-button]')));
  root.addEventListener('focusout', () => show(null));
  const press = (e: Event) => {
    const n = threadOf(e.target, '[data-thread-button]');
    if (n === null) return;
    pinned = pinned === n ? null : n;
    show(n);
  };
  root.addEventListener('click', press);
  // A mark of the request is a button for the keyboard too.
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (!(e.target as HTMLElement).closest('[data-thread-button]')) return;
    e.preventDefault();
    press(e);
  });
}

/** The root of the section around an element, which follows its threads. */
export function followAround(el: Element | null): HTMLElement | null {
  const root = el?.closest<HTMLElement>('[data-threads-root]') ?? null;
  if (root) followThreads(root);
  return root;
}
