# How the code is put together

Every piece has one job and one place, and knows only what stands below it. The rules
here are checked by `src/architecture.test.ts`, which fails when an import goes the wrong
way; the areas and what each may use are written there, as data.

## From the database to the screen

```
src/app            routes: a page's shell and metadata, HTTP handlers
   │
src/components     what is seen, one folder for each area
   │
src/lib  client    hooks and what the browser keeps ("use client", or a React hook)
   │
src/actions        what the browser may ask of the server: who asks, is it well formed, whom to hand it to
   │
src/lib  server    repositories and services ("server-only")
   │
src/lib  model     types, rules and wording; pure, imported from anywhere
   │
supabase           tables, Row Level Security, and the operations of the `ops` schema
```

- **Repository** (`src/lib/supabase/repository.ts`). Every query of the site is a method of a
  class that extends `Repository` (the server's rights) or `PublicRepository` (a visitor's, held
  back by Row Level Security), in its domain's `repository.ts`. A method is named for what it
  answers (`find`, `archive`, `ofMember`) and answers in the domain's own types, made from rows
  in `mappers.ts`. Nothing else writes `.from(…)` or `.rpc(…)`.
- **Caller** (`src/lib/auth/callers.ts`). Whom an action answers: `Anyone`, `SignedInMember` and
  under it `Insider`, `Admin` and under it `Root`. A domain that refuses in its own words extends
  the one it needs (`ProjectViewer extends Insider`).
- **Action** (`src/lib/actions/run-action.ts`). A Server Action is `runAction({ by, log, failed },
work)`: the caller is made sure of, the work runs, an `ActionError` is the answer in its own
  words and anything else is logged. `parseInput(schema, input)` checks what was sent. An action
  holds no query and no rule; `adminAction` adds the pages to refresh.
  In the browser an action is called through `answerOf` (`src/lib/result.ts`), or through
  `useSignedInData` for what a page loads: a connection that drops is then an answer (`OFFLINE`)
  like any refusal, and no button waits for ever.
- **Operation** (`tools/aiku-cli`, `supabase` schema `ops`, `src/lib/ops`). Every change of the
  society's records, from the site, the `aiku` command or an agent alike. The database checks the
  right, warns of what is out of the ordinary, and keeps the history.

## Components

React components are put together, not inherited: a shared piece is the base, and a feature
fills it. The bases, from the ground up:

- `src/components/ui`: controls and surfaces that know nothing of AIKU (`Button`, `CenterPeek`,
  `fields`, `Pill`, charts).
- `src/components/edit`: how anything is edited. `EditorPeek` is the panel, `useEditForm` its
  fields, `useOperations` how it saves and deletes, `PeopleInput`, `PdfField`, `ImageField` the
  inputs. An editor is these and its own fields.
- `src/components/people`: how a person is named anywhere (`PersonName`, `MemberTags`, `RoleSigns`).
- then one folder for each area, which may use the areas under it.

In a large component the state is apart from what is drawn: a hook (`use-….ts`) holds the state
and what can be done, a plain module in `src/lib` holds the rules so that they can be tested, and
the component draws. A file past about 300 lines usually holds more than one of the three.

An editor whose parts are kept under its own id (an AIKUTHON's winners, a project's files) saves
with `useSaveInParts`: it is given what it opened with, the form, how to make a new one and the
steps from one state to the other, and what was saved before a refusal is not saved again.

A surface over the page is a `CenterPeek` (over `useTopDialog`) or a `ConfirmDialog` (a native
`<dialog>`), never one of a feature's own: the page behind stays put, the focus stays inside and
goes back to what opened it, and Escape closes the one on top.

A panel or an editor that is opened from a page is loaded with `next/dynamic`; such an import may go
to an area above, as a link to its page would.
