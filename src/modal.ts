const toastEl = () => document.getElementById('toast') as HTMLDivElement;
const backdropEl = () => document.getElementById('modal-backdrop') as HTMLDivElement;
const modalTitleEl = () => document.getElementById('modal-title') as HTMLHeadingElement;
const modalBodyEl = () => document.getElementById('modal-body') as HTMLDivElement;
const modalCloseEl = () => document.getElementById('modal-close') as HTMLButtonElement;

let toastTimer = 0;
let lastFocused: HTMLElement | null = null;

export function showToast(message: string): void {
  const el = toastEl();
  el.textContent = message;
  el.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.hidden = true;
  }, 2400);
}

export interface ModalOptions {
  title: string;
  body: HTMLElement;
  onClose?: () => void;
}

export function openModal(options: ModalOptions): () => void {
  const backdrop = backdropEl();
  const body = modalBodyEl();
  lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  modalTitleEl().textContent = options.title;
  body.innerHTML = '';
  body.appendChild(options.body);
  backdrop.hidden = false;
  const focusTarget = body.querySelector<HTMLElement>('input, textarea, select, button') ?? modalCloseEl();
  focusTarget.focus();

  const close = () => {
    backdrop.hidden = true;
    document.removeEventListener('keydown', onKeyDown, true);
    backdrop.removeEventListener('mousedown', onBackdrop);
    options.onClose?.();
    lastFocused?.focus();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
    }
  };
  const onBackdrop = (event: MouseEvent) => {
    if (event.target === backdrop) close();
  };
  document.addEventListener('keydown', onKeyDown, true);
  backdrop.addEventListener('mousedown', onBackdrop);
  modalCloseEl().onclick = close;
  return close;
}

export function closeModal(): void {
  backdropEl().hidden = true;
  document.getElementById('modal-close')?.dispatchEvent(new Event('click'));
}

export function buildModalBody(html: string): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = html;
  return wrapper;
}

/** Clipboard with a fallback for non-secure contexts. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}
