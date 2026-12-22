# Project guide

- `src/main.jsx` owns the layout, hash navigation, authentication, and workspace API state. `src/dashboard.jsx` renders the overview and shared record widgets, `src/records.jsx` renders workspace pages, and `src/dialogs.jsx` handles record and authentication forms.
- `src/demo.js` contains fictitious, read-only preview data. Never copy demo records into private workspaces or persist CRM records in browser storage.
- `netlify/server/index.ts` handles `/api/*`. Authenticate before touching a record, scope every query to the verified Identity user, and verify ownership before linking a record to a contact. Keep server routes out of the frontend bundle.
- `db/schema.ts` is the Drizzle schema. Include a generated migration under `netlify/database/migrations/` with schema changes. Use integer USD cents for money, SQL dates for due dates and closing dates, and timezone-aware timestamps for interactions.
- Relationship stages use stable numeric positions. Rename at the same position or append new stages; do not reorder or remove stages without migrating existing contacts. A note is not a conversation and must not reset the last-interaction timer.
- Keep components and styles consistent with the existing blue/navy workspace. Use accessible controls, native labels, and neutral loading, empty, and error states.
