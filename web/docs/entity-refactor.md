# Entity refactor plan

A self-contained brief for whoever (human or agent) picks this up. Read
`AGENTS.md` first; everything there still applies. Keep the progress log at
the bottom current so the next session can resume without re-deriving state.

## Goal

Replace the per-page forms under `src/routes/(app)/{employee,organisation,admin}`
with one module per MO entity plus a small number of generic routes, without
changing what users can do or what MO receives. Along the way, move to Svelte 5
and remove svelte-forms.

## Where the code is today (verified 2026-12-04)

- Form pages are a grid of entity x context x operation. 67 `+page.svelte`
  files under `create/`, `edit/`, `terminate/` and `move/` total about 17,400
  lines; their `+page.server.ts` actions total about 1,600 more.
- The employee and org unit variants of a form differ by roughly 15 lines
  (compare `employee/[uuid]/edit/engagement/[engagement]/+page.svelte` with
  the `organisation/` twin). Everything else is copied.
- Each page holds every value twice: a plain `let` bound to the input
  component, and a svelte-forms `field()` for validation, wired with
  `bind:value` and `bind:name` on the same component. The reactivity
  footguns in `AGENTS.md` are symptoms of this.
- `+page.server.ts` actions only reshape FormData into a GraphQL input
  object and return it. The browser then calls MO itself through
  `graphQLClient()` with the user's token. The server never talks to MO.
- The onboarding wizard already does it the intended way: Fields components
  bound to a Values object (`src/lib/components/forms/entity/*Fields.svelte`,
  `types.ts`) and pure mappers to GraphQL input
  (`src/lib/userflow/mappers.ts`, tested in `tests/userflowPayload.test.ts`).
  Fields exist for employee, engagement, ituser, manager, address, and
  rolebinding values. No edit or terminate page uses them yet, and the org
  unit create pages do not either.
- `src/lib/components/tables/*Table.svelte` is the same story for lists:
  one 100 to 500 line component per entity, each with its own query, tense
  filter, sorting and edit/terminate links.
- Toolchain: Svelte 4.2, SvelteKit 2.8, vite 4.5, vite-plugin-svelte 2.5,
  svelte-check 3, vitest 1, svelte-preprocess. Unit tests in `tests/` are
  plain vitest with no component rendering.

## Target shape

One directory per entity, for example `src/lib/entities/engagement/`:

- `Fields.svelte` (moved from `components/forms/entity`) bound to a Values
  object and exposing `validate()`. Owns the entity's own data fetching
  (validity bounds, facet classes) through `createQuery` in
  `$lib/http/query.ts`.
- `values.ts`: the Values type and `defaultValues()`.
- `fragment.ts`: one GraphQL fragment selecting what the form, the table and
  the wizard all need. Codegen is near-operation-file; see `codegen.yml`.
- `mappers.ts`: pure functions `fromQuery(obj) -> Values`,
  `toCreateInput(values, ctx)`, `toUpdateInput(values, initial, ctx)`. Entity
  rules live here and get unit tests.
- `index.ts`: the registry entry. Label i18n key, read/create/update/terminate
  documents, which contexts offer it (`employee`, `org`, `admin`), which
  field the context fixes (person or org_unit), and the Fields component.

Generic UI on top of the registry:

- `EntityCreate`, `EntityEdit`, `EntityTerminate` components that take a
  registry entry and a context. Edit computes dirty as "values differ from
  `fromQuery(initial)`", so no per-page `hasChanges` block.
- Route files stay at today's URLs (bookmarks and e2e selectors) but shrink
  to a few lines that look up the entity and render the generic component.
  Collapse further to `[entity]` params only after everything is migrated.
- Terminate is one component: end date plus the entry's terminate document.
- Tables: a column-definition-driven table with per-entity cell slots,
  reusing `ValidityTableCell`, tense filtering and sorting. Keep
  `EngagementTable` bespoke; its manager and ituser lookups are special.

Decisions already made:

- Keep forms as full pages during the refactor. A right-hand drawer is
  not ruled out: once forms are generic components, the same component can
  render in a drawer through SvelteKit shallow routing, keeping the page URL
  canonical for links, reloads and e2e. Try it on one form after step 1, as
  its own MR, so UX changes never share an MR with a payload comparison.
  Watch for wide forms beside the org tree, svelte-select menus clipped by
  the panel, and losing unsaved edits on close.
- Delete the `+page.server.ts` actions once a mapper exists; do not keep
  both paths alive for an entity.
- Do not run `npx sv migrate svelte-5` across the legacy pages. They are
  being deleted; write the new code in runes and let old pages stay in
  legacy mode until replaced.

## Order of work

Each numbered item is one MR. Smaller is better; an MR that converts one
entity end to end is the ideal size.

0. **Svelte 5 toolchain bump, legacy mode.** Bump svelte to 5, vite to 5 or
   6, `@sveltejs/vite-plugin-svelte` to 4 or 5, svelte-check to 4,
   `@testing-library/svelte` to 5, vitest to 2 or 3. Replace
   `svelte-preprocess` with `vitePreprocess` in `svelte.config.js`. Do not
   touch component code beyond what fails to compile. svelte-select 5.8,
   svelte-i18n 4, svelte-floating-ui 1.5 and svelte-forms 2.3 are expected
   to keep working as legacy consumers; verify, do not assume. Gate: full
   `yarn verify` plus the production-build e2e run described in `AGENTS.md`.
1. **Engagement end to end.** Move `EngagementFields` to
   `src/lib/entities/engagement/`, convert it to runes, add `fromQuery` and
   `toUpdateInput`, build `EntityEdit` and `EntityTerminate` against it, and
   point all six engagement routes (employee and org, create/edit/terminate)
   at the generic components. Delete the six `+page.server.ts`. This MR sets
   the pattern; spend the review budget here.
2. **Entities that already have Fields:** address, ituser (with rolebinding),
   manager. Same recipe. Update the wizard's registry and mappers to import
   from the new location; `tests/userflowPayload.test.ts` must stay green
   without edits to its expectations.
3. **Remaining employee/org entities:** association, itassociation, leave,
   owner, rolebinding (standalone), kle, org unit, employee. Each needs a new
   Fields component extracted from its current edit page, which is the most
   complete version of the form.
4. **Admin entities:** class (facet), itsystem, role-automation. Same shape,
   `admin` context.
5. **Move pages** (`organisation/[[uuid]]/move/unit` and `move/engagements`)
   and `explicit-manager`. Evaluate whether they fit the registry; if not,
   just remove their server actions and svelte-forms usage.
6. **Remove svelte-forms** from `package.json` once no import remains.
7. **Tables**, one entity per MR, generic table first.
8. **Collapse routes to `[entity]` params** and delete the per-entity route
   directories. Update e2e helpers that build URLs.

Step 0 before step 1 is deliberate: writing the new layer in runes avoids
writing every Fields component twice, and the bump is cheap while components
still run in legacy mode.

## Per-MR checklist

- `yarn test`, then `yarn verify` with a local MO.
- Production build e2e as in `AGENTS.md` (`yarn build && yarn preview`,
  `BASE_URL=http://localhost:4173`, the CI job's `PUBLIC_*` variables).
  Reactivity loops that freeze only the production build are real here.
- Payload capture on both refs: `PAYLOAD_LABEL=old yarn e2e payloads` on
  master and `PAYLOAD_LABEL=new yarn e2e payloads` on the branch. The diff
  goes in the MR description and should be empty for a pure refactor.
- New mapper functions get unit tests in `tests/`, including the entity
  rules listed below.
- Commit style and fixup conventions from `AGENTS.md`. Branch from
  `master`, not from a feature branch.

## Entity rules that must survive the generic layer

These are the things a generic form would silently lose. Each belongs in the
entity's `mappers.ts` or `Fields.svelte`, with a comment stating the
constraint.

- Validity bounds come from the chosen org unit (`getValidities`), and the
  datepickers clamp to them.
- Facet selects only offer classes valid on the chosen start date
  (`getClasses` with `currentDate`), and are disabled without a start date
  or after a failed fetch. See the comment block in the current employee
  edit engagement page for the accepted gaps.
- `PUBLIC_SHOW_EXTENSION_1` and `PUBLIC_SHOW_EXTENSION_4` change which
  engagement inputs render and relabel job function.
- `explicit_manager` is sent only when it changed; MO keeps the link when
  the key is omitted and unsets it on null.
- `validity.to` is exclusive in GraphQL v29. Convert with `lastValidDay` and
  `moValidityTo` from `$lib/utils/date.ts`, never by hand.
- On create, an ituser's rolebindings share the ituser's dates.
- The wizard reserves client-side uuids so a retry after partial failure
  does not create duplicates (`reserveUserflowUuids`). Keep that path intact.
- Select seeding rules from `AGENTS.md`: `iterable={undefined}` while
  loading, never an empty name, seed `undefined` rather than an empty object.

## Progress log

Append one line per MR: date, step number, branch or MR, what changed, what
was left out and why.

- 2026-12-04: plan written. No code changed yet.
