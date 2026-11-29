# practice-app (working name)

*Practice doesn't make perfect. Perfect practice does.*

A practice app for any instrument that every user can shape into their own tool: ready-made modules, a builder to
combine them, and a request flow where a Claude agent builds what's missing (after approval).

- `app/`: the guitar practice app, moved here from drumhof-site (`gitaar/`) with its full history. Still the
  live version at drumhof.com/gitaar; this copy doesn't run standalone yet (it imports `../huiswerk/firebase-config.js`).
- `docs/architecture.md`: the plan: core, instrument profiles, modules, items, the three customization
  layers, data model and order of work.
