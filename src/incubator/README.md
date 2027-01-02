# Incubator

A project that will ship as its own package starts here, inside PAL, so PAL can run it in shadow mode before it is released.

Each folder is one future package:

- It imports only itself and npm packages, never the rest of `src/` (a klint rule enforces this).
- Its `index.ts` exports exactly the API the package will publish, and PAL imports only that file.
- Leaving the incubator is one change: publish the folder as a package, pin it in `package.json`, point the import at the package and delete the folder.

| Folder    | Becomes                                                                 | Used by                                                                                                                                                            |
| --------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `shield/` | the shield screening package: `screen(content, { source: "external" })` | `src/safety/injection-screen.ts`, shadow-mode screening of tool results from outside sources; `src/safety/security.ts`, which refuses commands that skip git hooks |
