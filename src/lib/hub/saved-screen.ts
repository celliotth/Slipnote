/** Where a browser that connected itself through /tv keeps its screen link secret. */
const KEY = "slipnote-hub-token";

export function looksLikeScreenToken(token: string | null | undefined): token is string {
  return !!token && /^[A-Za-z0-9_-]{24,64}$/.test(token);
}

export function savedScreen(): string | null {
  try {
    const token = localStorage.getItem(KEY);
    return looksLikeScreenToken(token) ? token : null;
  } catch {
    return null;
  }
}

export function saveScreen(token: string): void {
  try {
    localStorage.setItem(KEY, token);
  } catch {
    // Private mode: the screen still works, it just shows a new code after a restart.
  }
}

/** Forget the saved secret if it is this one. True when it was. */
export function forgetSavedScreen(token: string): boolean {
  if (savedScreen() !== token) return false;
  try {
    localStorage.removeItem(KEY);
  } catch {
    return false;
  }
  return true;
}
