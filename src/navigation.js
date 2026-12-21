import { formatRoute, historyMove, moveTrail, parseRoute } from './router.js';

const longestTrail = 60;

/**
 * Keeps the address and the browser's history in step with the screen.
 * host: {
 *   current() → the route on screen,
 *   show(route) → brings that screen up; resolves to false when it could not,
 *   hold() → true when what is open must not be left yet (unsaved work), after telling why,
 *   title(route) → title of the page
 * }
 */
export function createNavigation({ current, show, hold, title }) {
  // The entry of the history we are on. trail: the addresses before it; index: its rank, to come back to it.
  let entry = { route: parseRoute(location), trail: [], index: 0 };
  let started = false;
  let queued = false;
  let showing = 0;
  // Moving through the history takes a moment: 'leaving' once a window closed, 'returning' when leaving was refused.
  let moving = '';

  function read() {
    const saved = history.state?.rameau;
    return saved?.route ? saved : { route: parseRoute(location), trail: [], index: entry.index };
  }
  function write(method, route) {
    entry = { ...entry, route };
    history[method]({ ...history.state, rameau: entry }, '', formatRoute(route));
  }
  function settle() {
    document.title = title(entry.route);
  }

  function follow() {
    queued = false;
    if (!started || showing || moving) return;
    const route = current();
    if (route.session === entry.route.session && route.tree !== entry.route.tree) {
      entry.trail = moveTrail(entry.trail, entry.route.tree, route.tree);
      entry.route = { ...entry.route, tree: route.tree };
      history.replaceState(history.state, '', formatRoute(entry.route));
    }
    const move = historyMove(entry.route, route, entry.trail);
    if (move.type === 'back') {
      moving = 'leaving';
      history.go(-move.steps);
      // Should the browser not have that entry any more, stay here.
      setTimeout(() => {
        if (moving !== 'leaving') return;
        moving = '';
        write('replaceState', current());
        settle();
      }, 700);
      return;
    }
    if (move.type === 'push') {
      entry = { route, trail: [...entry.trail, formatRoute(entry.route)].slice(-longestTrail), index: entry.index + 1 };
      write('pushState', route);
    } else write('replaceState', route);
    settle();
  }

  /** To call after anything that may have changed the screen. */
  function sync() {
    if (queued) return;
    queued = true;
    // Wait for the end of the current action: closing a window to open another is one move.
    setTimeout(follow);
  }

  async function present(route) {
    const turn = ++showing;
    const shown = await show(route);
    if (turn !== showing) return;
    showing = 0;
    if (shown !== false) write('replaceState', current());
    settle();
  }

  window.addEventListener('popstate', () => {
    const next = read();
    if (moving === 'returning') {
      moving = '';
      return sync();
    }
    if (moving === 'leaving') {
      moving = '';
      entry = next;
      write('replaceState', current());
      return settle();
    }
    if (hold()) {
      const steps = entry.index - next.index;
      if (steps) {
        moving = 'returning';
        history.go(steps);
      }
      return;
    }
    entry = next;
    present(entry.route);
  });

  return {
    sync,
    /** Follows a link to another screen. */
    go(address) {
      const route = parseRoute(new URL(address, location.origin));
      if (address === formatRoute(entry.route)) return;
      entry = { route, trail: [...entry.trail, formatRoute(entry.route)].slice(-longestTrail), index: entry.index + 1 };
      write('pushState', route);
      return present(route);
    },
    /** The screen asked for when the page opened. */
    initial: () => read().route,
    start(route) {
      entry = { ...read(), route };
      started = true;
      return present(route);
    },
  };
}
