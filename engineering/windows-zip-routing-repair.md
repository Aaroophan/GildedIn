# Windows ZIP extraction: safe legacy robots route repair

This project's older ZIPs contained `src/app/robots.ts`, the static robots metadata function. The canonical current implementation is `src/app/robots.txt/route.ts`. Extracting a new ZIP over an old folder can preserve obsolete files not present in the ZIP and cause Next.js to reject the duplicate `/robots.txt` routes. Deleting `node_modules` or running `npm ci` does not remove obsolete app routes.

## Commands

From the project root in PowerShell:

```powershell
npm ci
npm run repair:routing
npm run check:routing
npm run typecheck
npm run build
npm run dev
```

`predev` and `prebuild` now run the repair and route checker automatically. If the tree is already clean, `repair:routing` prints `already clean` and changes nothing.

The repair refuses to remove an edited `robots.ts`, only deletes an exact known legacy Issue 1 stub (CRLF/LF equivalent), and requires the canonical host-aware route to exist. When removing the known obsolete file, it also clears the `.next` cache. A manually edited or unexpected `robots.ts` requires code review; **never remove the canonical `robots.txt/route.ts` handler**.

## Database safety

The repair and checker do not connect to the network or touch MongoDB. The application uses the root `.env` and an Atlas `gildedin_dev` database. Run `npm run db:cloud:check` read-only first. Initialize only if it reports `safeToInitialize: true` for an empty dedicated database; do not initialize an existing unrelated `User` database.

## Evidence distinction

This change restores the missing package script from a previously supplied ZIP. The user confirmed that removing the conflicting file allowed `npm run typecheck`, `npm run build`, and Next dev to succeed on Windows. That runtime success is user-observed, not a claim that this execution environment has built a production artifact. Tests for automatic repair and refusal cases are source-level and synthetic.

`npm ci` still reports one critical npm advisory in the user's environment. Investigate `npm audit` before public deployment; don't apply blind forced updates. Keep the root `.env` and project ZIP private because the environment file may contain provider credentials.
