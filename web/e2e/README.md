# e2e tests

Playwright tests against the local dev setup, built for the form refactors:
they verify that a rewritten form still behaves like the old one (same
submitted payloads, working selects and refetches, no freezes). All tests log
in as `bruce` and block GraphQL mutations from the page, so forms can never
write to MO.

The same suite runs in CI (the `E2E tests` job): MO, Keycloak and the
database start as GitLab services via os2mo's integration-test template, the
frontend is the image the pipeline built, started as a service too, and
`seed.cjs` bootstraps the empty database. All URLs come from `MO_URL`, `KEYCLOAK_URL`
and `BASE_URL`, defaulting to the local dev setup. The pipeline is the
gate; running locally is optional, just much faster feedback.

**Prerequisites locally:** the frontend dev server on `localhost:5173`
(`docker compose up -d` in this repo), MO + Keycloak on `localhost:5000`.
After resetting MO, run `node e2e/seed.cjs` — it idempotently creates the
facets and classes the forms need, and on a completely empty database also
the organisation, an org unit, an employee and an engagement.

## Waiting

Wait for what the page does, not for time. `helpers.ts` has the signals:

- `graphqlIdle` after anything that refetches, such as a date change
- `submitForm` to submit and wait until the form has sent its mutation or
  decided not to, so "nothing was sent" can be asserted
- the `pick*` helpers, which return once the pick has landed

The one fixed wait left (`refetch.spec.ts`) outlasts the navbar's own date
timer, which nothing outside the page can observe.

## Commands

```
yarn verify                    # unit tests + the e2e suite
yarn e2e                       # just the e2e suite
yarn e2e --headed              # watch it in a visible browser
yarn e2e -g "create class"     # filter by test name
```

## smoke.spec.ts

Touches every form (set date, pick all selects, change date, pick again) and
fails if a page crashes, freezes, or stops responding.

## refetch.spec.ts

Seeds a future-only class via the API, then asserts it appears in the
engagement form's options when the global date moves into its validity, is
pickable, is cleared again as a stale selection, and vanishes when the date
moves back. The class is deleted afterwards; if a crashed run leaves it
behind, its user_key is prefixed `refetch-probe-`.

## userflow.spec.ts

Fills every step of the onboarding wizard (employee, engagement, ituser with
a rolebinding, manager with a primary class, address) and asserts the captured `UserFlowCreate`
variables: every detail must reference the employee's client-generated uuid,
the rolebinding must reference the ituser's, and each must carry what was
picked on its step.

## managerPrimary.spec.ts

A unit has at most one primary manager role, which MO does not enforce, so
the manager forms do. Seeds a probe person and two probe units via the API,
one where the probe person holds two manager roles, one of them primary, and
one without a primary manager, then asserts that:

- the create forms send the primary class, or list the existing primary
  manager and block the submit;
- a failed lookup blocks the submit;
- the edit forms keep a manager role's own primary and can unset it, while
  the person's other role in the unit still conflicts.

The probe data is deleted afterwards;
if a crashed run leaves it behind, the units' user_keys are prefixed
`primary-probe-` and the person is named `Primary Probe Holder`.

## explicitManager.spec.ts

Seeds a manager holding roles in two probe units, a person with a single
one, and a staff member whose engagement points at the manager's first role,
then asserts that:

- the engagement table shows the explicit manager with its marker, on the
  employee and the unit page;
- the create form sends the picked manager role, picks a person's only role
  by itself, and does not submit a person without one;
- the edit form leaves the explicit manager out of an unrelated edit, so MO
  keeps it, and sends null when its person is cleared, on the employee and the
  unit page.
- the bulk form sends the picked manager role for the checked engagements
  only, and null when no role is picked.

The staff member is a probe person because the smoke suite edits the fixture
person's engagement in parallel. Leftovers from a crashed run: a unit
prefixed `explicit-probe-` and people named `Explicit Probe Manager` /
`Explicit Probe Solo` / `Explicit Probe Staff`.

## engagementManagers.spec.ts

The unit page's engagement table looks up the unit's managers once, and asks
MO again for the rows of the unit's own managers, with that person excluded.
Seeds a parent unit with a manager and, below it, a unit with two managers, a
unit with one manager and an employee, and a unit whose only manager role
passes from one person to another 30 days out. Each manager has an engagement
in their own unit. Asserts that:

- each of two managers shows the other, not themselves;
- the only manager shows the parent unit's manager, and the employee shows
  them;
- both holders of the passed-on role show the parent unit's manager, not each
  other, under the future, whose period holds both of them.

Showing the parent unit's manager relies on `PUBLIC_INHERIT_MANAGER`, which CI
and the dev setup set. Leftovers from a crashed run: units prefixed
`managers-probe-` and people named `Managers Probe …`.

## moveEngagements.spec.ts

Seeds a probe person with an engagement that has an end date, in one of two
probe units, then asserts that moving it sends the engagement, the target
unit and the engagement's own end date. Leftovers from a crashed run: units
prefixed `move-probe-` and a person named `Move Probe Staff`.

## tradeUnions.spec.ts

The association forms list the trade unions valid on the form's start date,
grouped by confederation. Seeds a probe confederation with one trade union
valid today and one valid only 60 days out, plus an association on the
fixture person and unit with the first one, then asserts that:

- the create forms offer the future trade union only from its start date,
  post it when picked, and drop it, posted and shown alike, when the start
  date moves back;
- the edit forms keep the association's trade union and offer the future one
  at a later start date.

The probe data is deleted afterwards; if a crashed run leaves it behind, the
classes' user_keys are prefixed `tradeunion-probe-`.

## policies.spec.ts

Only admins may read policies, and the e2e user is not one, so the edit
tests answer the policy query with a fixture policy. Asserts that:

- a user MO refuses policies to, such as the e2e user, is told so on the list
  and the edit page;
- the create form sends the picked roles, fields, mutators and conditions;
- an untouched form shows no errors, and an invalid submit sends nothing and
  opens the closed group holding the problem;
- saving an unchanged policy sends it back exactly as it was read, including
  a rule on a collection the frontend's schema does not know;
- deleting declares the policy as `null`;
- a managed policy is shown read-only, without save or delete;
- deprecated fields are offered, marked as deprecated;
- a condition MO cannot parse is shown under its own grant, matched by the
  rule's index in what was sent (MO's answer is faked, as a real one would
  need an admin);
- copying a policy, managed or not, starts a new one with the same rules,
  taking what is on screen, unsaved edits included;
- a syntax error in a condition is pointed out as you type, as a warning
  only: the save still goes to MO, which decides; and a grant with nothing
  ticked says it will not be saved;
- a collection picked by mistake can be removed whole, with everything
  granted in it.

Nothing is written to MO, so nothing is left behind.

## payloads.spec.ts

Records what the engagement forms would submit. Skipped unless
`PAYLOAD_LABEL` is set, and excluded from CI entirely — a skip in the CI
report therefore always means the seed is broken. Run on two refs — the `new` run diffs against the
old file; any difference must be deliberate and mentioned in the MR.

```
PAYLOAD_LABEL=old yarn e2e payloads    # on the baseline ref
git checkout <branch>
PAYLOAD_LABEL=new yarn e2e payloads    # captures and diffs against old
```

## reports.spec.ts

Uploads two probe reports to MO's export store, `e2e-probe-report.csv` and
`e2e-probe-notes.json`. Asserts that a report downloads under its own name
and contents, and that an unsupported file type shows the error toast and
downloads nothing. Network and MO failures cannot be produced on demand, so
those tests answer the file query themselves and assert the error toast. Every
failure must leave no page error and the download button usable again.
