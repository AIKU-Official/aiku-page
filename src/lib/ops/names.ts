import type { catalog } from "@aiku/core";

/** The name of an operation in the catalog. A type only, so the browser downloads no catalog. */
export type OperationName = (typeof catalog)[number]["name"];

type Areas = (typeof catalog)[number]["capability"];

/** What a member may be allowed to do: "sessions:write". */
export type Capability = Areas;
