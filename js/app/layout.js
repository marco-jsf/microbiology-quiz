// The only place that decides compact vs wide. CSS reads body.is-compact /
// body.is-wide; a change only toggles the classes and tells the listener
// (screens and lessons are never rebuilt for it).
export const WIDE_QUERY = '(min-width: 900px) and (min-height: 520px)';

let mq = null;
let current = 'compact';

function apply() {
  current = mq && mq.matches ? 'wide' : 'compact';
  const b = document.body;
  b.classList.toggle('is-wide', current === 'wide');
  b.classList.toggle('is-compact', current === 'compact');
  return current;
}

// Sets the body classes now; onChange(layout) runs on every later change.
export function initLayout(onChange) {
  if (!mq) mq = matchMedia(WIDE_QUERY);
  apply();
  const handler = () => {
    const before = current;
    if (apply() !== before && onChange) onChange(current);
  };
  if (mq.addEventListener) mq.addEventListener('change', handler);
  else if (mq.addListener) mq.addListener(handler);   // Safari < 14
  return current;
}

export function currentLayout() { return current; }
