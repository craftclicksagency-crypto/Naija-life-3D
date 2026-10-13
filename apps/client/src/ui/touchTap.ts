import type React from 'react';

/**
 * Props that make a button respond to a tap from *any* finger.
 *
 * Browsers synthesise `click` only for the primary touch, so a second finger tapping a
 * button while the first holds the joystick would do nothing. This adds a `touchend`
 * handler that activates the button when the finger lifts over it, and prevents the
 * synthesised click so a normal single tap still fires exactly once. Mouse and keyboard
 * keep using `onClick`.
 */
export function tapProps(handler: () => void): Pick<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'onTouchEnd'> {
  return {
    onClick: handler,
    onTouchEnd: (e) => {
      const t = e.changedTouches[0];
      if (!t) return;
      const r = e.currentTarget.getBoundingClientRect();
      const inside = t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom;
      if (!inside) return; // finger slid off: no activation (same as a cancelled tap)
      e.preventDefault(); // no synthesised click → no double activation
      if ((e.currentTarget as HTMLButtonElement).disabled) return;
      handler();
    },
  };
}
