/*
 * Store cart (simulated store, see docs/store.md).
 * Keeps the visitor's address and selection for the browser tab (sessionStorage), and runs the
 * idle timer behind the "Still thinking it over?" notice. Contact details are never stored.
 * When Adobe Commerce is connected, the cart drop-in replaces the storage part.
 */

const CART_KEY = 'viasat-store-cart';
// input, change and focusin also count: autofill and the native date picker send no key or
// pointer events to the page
const ACTIVITY_EVENTS = [
  'pointermove', 'pointerdown', 'keydown', 'scroll', 'touchstart', 'wheel', 'input', 'change', 'focusin',
];

const EMPTY = () => ({ address: null, plan: '', addons: [] });

/** @returns {{address: object|null, plan: string, addons: string[]}} */
export function getCart() {
  try {
    const cart = JSON.parse(sessionStorage.getItem(CART_KEY) || 'null');
    return cart && typeof cart === 'object' ? { ...EMPTY(), ...cart } : EMPTY();
  } catch {
    return EMPTY();
  }
}

/**
 * Saves the cart for this tab.
 * @param {{address: object|null, plan: string, addons: string[]}} cart
 */
export function saveCart(cart) {
  try {
    sessionStorage.setItem(CART_KEY, JSON.stringify(cart));
  } catch {
    // storage full or blocked: the store still works, the cart just isn't kept
  }
}

export function clearCart() {
  try {
    sessionStorage.removeItem(CART_KEY);
  } catch {
    // nothing to clear
  }
}

/**
 * Calls onIdle once after `delayMs` without pointer, key, scroll, touch or form activity.
 * Any activity restarts the wait. Returns a function that stops the timer.
 * @param {number} delayMs Idle time in milliseconds
 * @param {() => void} onIdle Called once when the visitor has been idle
 * @returns {() => void} stop
 */
export function startIdleTimer(delayMs, onIdle) {
  let timer;
  const restart = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      // eslint-disable-next-line no-use-before-define
      stop();
      onIdle();
    }, delayMs);
  };
  const stop = () => {
    clearTimeout(timer);
    ACTIVITY_EVENTS.forEach((type) => document.removeEventListener(type, restart));
  };
  ACTIVITY_EVENTS.forEach((type) => document.addEventListener(type, restart, { passive: true }));
  restart();
  return stop;
}
