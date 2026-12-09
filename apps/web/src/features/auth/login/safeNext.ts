/**
 * Where to go after signing in: only a same-site path ("/orders"), never another site
 * ("//evil.example", "/\\evil.example", "https://…"). Anything else gives null.
 */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return null;
  }
  // Control characters (tabs, newlines) can be stripped by browsers into "//".
  for (const char of next) {
    const code = char.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) return null;
  }
  return next;
}

/** Each role's own area; buyers stay where they were. */
export const ROLE_HOME: Partial<Record<string, string>> = {
  rider: "/rider",
  seller: "/seller",
  admin: "/admin",
};
