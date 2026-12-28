import type { TouchControls, TouchScheme } from '../core/touch';

/** First words to somebody who plays with fingers. */
export function touchHint(scheme: TouchScheme): string {
  if (window.innerHeight > window.innerWidth) return 'Удобнее играть, повернув телефон боком';
  if (scheme === 'tilt') return 'Наклоняйте телефон, как руль';
  if (scheme === 'auto') return 'Касайтесь левой или правой стороны экрана';
  return 'Кнопки можно передвинуть в настройках';
}

/** The permission for tilt lasts only until the page is reloaded. Must run inside a tap. */
export function wakeTilt(touch: TouchControls, scheme: TouchScheme, say: (text: string, seconds?: number) => void) {
  if (scheme !== 'tilt') return;
  void touch.enableTilt().then((ok) => {
    if (!ok) say('Нет доступа к наклону: выберите другую схему в настройках', 4);
  });
}

/** Uses the whole screen and stays sideways where the browser allows it. Must run inside a tap. */
export function goFullScreen() {
  if (document.fullscreenElement) return;
  const lock = (screen.orientation as unknown as { lock?: (o: string) => Promise<void> } | undefined)?.lock;
  document.documentElement
    .requestFullscreen?.({ navigationUI: 'hide' })
    .then(() => lock?.call(screen.orientation, 'landscape'))
    .catch(() => {});
}

/**
 * Buttons that must answer while another finger holds the gas: browsers make a click only from
 * a finger that is alone on the screen, so here the lifted finger itself counts as a tap.
 */
export function onTap(root: HTMLElement, act: (button: HTMLButtonElement) => void) {
  const button = (node: EventTarget | Element | null) => (node as HTMLElement | null)?.closest?.<HTMLButtonElement>('button') ?? null;
  root.addEventListener('touchend', (e) => {
    // The click that follows a lone tap would press the button twice.
    if (e.cancelable) e.preventDefault();
    const t = e.changedTouches[0];
    const b = button(t.target);
    if (b && b === button(document.elementFromPoint(t.clientX, t.clientY))) act(b);
  });
  root.addEventListener('click', (e) => {
    const b = button(e.target);
    if (b) act(b);
  });
}
