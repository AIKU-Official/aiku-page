import type { OperationName } from "./names";
import type { Step } from "./steps";

/** What an editor's form becomes on its way to an operation. */
type Args = Record<string, unknown>;

/** The arguments whose value is not what it was: what an update is given. */
export function changedArgs(before: Args, after: Args): Args {
  return Object.fromEntries(
    Object.entries(after).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key]),
    ),
  );
}

/** The arguments that say something: what an add is given, empty fields left out. */
export function filledArgs(args: Args): Args {
  return Object.fromEntries(
    Object.entries(args).filter(
      ([, value]) =>
        value !== "" &&
        value !== null &&
        value !== undefined &&
        !(Array.isArray(value) && !value.length),
    ),
  );
}

/** The step that makes a `change` to the thing `of` names ({ project: id }); none when nothing changed. */
export const changeSteps = (name: OperationName, of: Args, change: Args): Step[] =>
  Object.keys(change).length ? [{ name, args: { ...of, ...change } }] : [];
