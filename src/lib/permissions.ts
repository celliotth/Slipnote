/**
 * What a child account may use. Everything not listed here is refused, so a new feature is closed
 * to children until someone decides to open it.
 *
 * Children can: read and add notes, lists, the board, shopping, tick off chores, see the day, and
 * print slips. They can't: change settings, printers or people, see troubleshooting, add or edit
 * chores and children, connect calendars, or manage print jobs.
 */
type Rule = { path: RegExp; methods?: readonly string[] };

const CHILD_ALLOWED: Rule[] = [
  { path: /^\/api\/auth\// },
  { path: /^\/api\/version$/, methods: ["GET"] },
  { path: /^\/api\/household\/people$/, methods: ["GET"] },
  { path: /^\/api\/household\/settings$/, methods: ["GET"] }, // the colour theme
  { path: /^\/api\/printers$/, methods: ["GET"] }, // pick a printer, not change one
  { path: /^\/api\/(todos|board|notes|sent|scheduled-notes|surprise-notes|voice|shopping|user|push|presence)(\/|$)/ },
  { path: /^\/api\/meals\//, methods: ["GET"] },
  { path: /^\/api\/today$/, methods: ["GET"] },
  { path: /^\/api\/kids\/mine$/, methods: ["GET"] },
  { path: /^\/api\/kids\/children$/, methods: ["GET"] },
  { path: /^\/api\/kids\/chores\/[^/]+\/complete$/, methods: ["POST"] },
  { path: /^\/api\/kids\/children\/[^/]+\/print$/, methods: ["POST"] },
  { path: /^\/api\/print\/(preview|enqueue|quick|photo\/preview)$/ },
  { path: /^\/api\/print\/jobs$/, methods: ["GET"] },
  { path: /^\/api\/print\/jobs\/[^/]+\/reprint$/, methods: ["POST"] },
];

export function childMayCall(pathname: string, method: string): boolean {
  const path = pathname.split("?")[0] ?? "";
  // Refuse anything that could be dressed up to look like an allowed prefix.
  if (/\.\.|\/\/|\\|%/.test(path)) return false;
  const m = method.toUpperCase();
  return CHILD_ALLOWED.some((r) => r.path.test(path) && (!r.methods || r.methods.includes(m)));
}
