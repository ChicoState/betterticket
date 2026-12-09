const defaultReturnPath = "/tickets";

/** Links to the sign-in gateway, returning to `path` afterwards. */
export function signInHref(path: string): string {
  return `/?${new URLSearchParams({ next: path }).toString()}`;
}

/**
 * Returns `value` only when it is a same-origin path other than the gateway itself, so a crafted
 * `next` parameter cannot send a visitor to another site after they sign in. The value is resolved
 * the way the browser would, because browsers ignore tabs and newlines and treat `\` like `/`.
 */
export function safeReturnPath(value: string | null): string {
  if (!value?.startsWith("/")) {
    return defaultReturnPath;
  }

  const origin = window.location.origin;
  let resolved: URL;
  try {
    resolved = new URL(value, origin);
  } catch {
    return defaultReturnPath;
  }

  const path = `${resolved.pathname}${resolved.search}${resolved.hash}`;
  return resolved.origin !== origin || path === "/" || /[\\\s]/.test(value)
    ? defaultReturnPath
    : path;
}
