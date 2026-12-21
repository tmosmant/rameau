/**
 * A button that opens a menu, with the usual keyboard.
 * fill(panel) writes the items each time it opens, and may take its time.
 */
export function createMenu(button, panel, fill) {
  const items = () => [...panel.querySelectorAll('[role^="menuitem"]:not(:disabled)')];

  function close(focus = false) {
    if (panel.hidden) return;
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (focus) button.focus({ preventScroll: true });
  }
  async function open() {
    await fill(panel);
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    (panel.querySelector('[aria-checked="true"]:not(:disabled)') ?? items()[0])?.focus({ preventScroll: true });
  }

  button.addEventListener('click', () => {
    if (panel.hidden) open();
    else close();
  });
  panel.addEventListener('keydown', event => {
    const list = items();
    const at = list.indexOf(document.activeElement);
    const move = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[event.key];
    if (move !== undefined) {
      event.preventDefault();
      list[(move + list.length) % list.length]?.focus();
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    }
    if (event.key === 'Tab') close();
  });
  document.addEventListener('click', event => {
    if (!event.composedPath().includes(panel.parentElement)) close();
  });

  return { open, close };
}
