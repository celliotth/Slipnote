# @slipnote/print-engine

Portable ESC/POS formatting and transports. Used by:

- The Next.js web app (Docker / Pi / Unraid)
- `scripts/print-worker.ts` (queue worker)
- **Planned** native desktop bundles (tray app spawns the same worker + embedded server)

This package has **no Next.js imports** so it can ship inside a single-binary desktop host later.