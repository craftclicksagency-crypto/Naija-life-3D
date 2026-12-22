import { useEffect } from 'react';

/** Marks the page while a panel is showing, for CSS that would need :has() (missing in the Galaxy S7's Chrome 101). */
export function useBodyClass(name: string, on: boolean) {
  useEffect(() => {
    if (!on) return;
    document.body.classList.add(name);
    return () => document.body.classList.remove(name);
  }, [name, on]);
}
