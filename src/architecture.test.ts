import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Keeps the code in the shape docs/ARCHITECTURE.md draws: what each area may use, as data.
 * An area not named here fails too, so a new one is placed when it is made.
 */

/** Areas of src/lib from the ground up; each may use those before it. */
const LIB_ORDER = [
  // Knows nothing of AIKU.
  ["result", "validation", "env.public", "env.server", "ranks", "ui", "time"],
  ["supabase", "cache"],
  // What AIKU's records are made of.
  ["seasons", "activity", "tags", "storage"],
  ["access", "markdown"],
  ["members"],
  ["auth"],
  // The two ways in: Server Actions, and operations.
  ["actions", "oauth"],
  ["ops"],
  // One area for each part of the site.
  ["studio", "aikuthons", "news", "projects", "recruitment", "points", "attendance", "admin"],
  ["profile", "manage", "navigation", "site"],
];

/** Areas of src/components from the ground up. */
const COMPONENT_ORDER = [
  ["ui"],
  ["navigation", "markdown", "edit"],
  ["people"],
  ["auth", "points"],
  ["news", "projects", "aikuthon", "recruitment", "curriculum", "activities", "attendance"],
  ["profile", "studio"],
  ["members"],
  ["manage", "admin", "layout", "home"],
];

/** Within one line of the orders above, who may use whom. */
const BESIDE: Record<string, readonly string[]> = {
  "lib/recruitment": ["lib/studio"],
  "lib/studio": ["lib/aikuthons"],
  "lib/attendance": ["lib/studio"],
};

type Kind = "model" | "server" | "client";

const files = readdirSync("src", { recursive: true, encoding: "utf8" })
  .filter((path) => /\.tsx?$/.test(path) && !path.includes(".test."))
  .map((path) => join("src", path));
const text = new Map(files.map((file) => [file, readFileSync(file, "utf8")]));

const resolve = (from: string, specifier: string) => {
  const base = specifier.startsWith("@/")
    ? join("src", specifier.slice(2))
    : specifier.startsWith(".")
      ? join(dirname(from), specifier)
      : null;
  if (!base) return null;
  return (
    ["", ".ts", ".tsx"]
      .map((ending) => base + ending)
      .find((path) => existsSync(path) && statSync(path).isFile()) ?? null
  );
};

type Import = { to: string; typeOnly: boolean };
/** What a file imports with an import statement. `import()` is left out: it opens something, as a link does. */
const importsOf = (file: string): Import[] =>
  [...text.get(file)!.matchAll(/^(?:import|export)\s+(type\s+)?(?:[^;"']*?\sfrom\s+)?"([^"]+)";/gm)]
    .map(([, type, specifier]) => ({ to: resolve(file, specifier), typeOnly: Boolean(type) }))
    .filter((found): found is Import => found.to !== null);

/** "lib/studio", "components/edit", "actions", "app". */
const areaOf = (file: string) => {
  const [, layer, area] = file.split("/");
  return layer === "lib" || layer === "components"
    ? `${layer}/${area.replace(/\.tsx?$/, "")}`
    : layer.replace(/\.ts$/, "");
};
const kindOf = (file: string): Kind => {
  const code = text.get(file)!;
  if (/^import "server-only";/m.test(code)) return "server";
  return /^"use client";/m.test(code) || /from "react"/.test(code) ? "client" : "model";
};
/** How high a file stands: what it imports stands no higher. */
const heightOf = (file: string) => {
  const [, layer] = file.split("/");
  if (layer === "lib") return { model: 0, server: 1, client: 3 }[kindOf(file)];
  return { actions: 2, components: 4 }[layer] ?? 5;
};

const edges = files.flatMap((from) => importsOf(from).map((found) => ({ from, ...found })));
const line = ({ from, to }: { from: string; to: string }) => `${from} → ${to}`;

describe("the layers", () => {
  it("are imported from above only", () => {
    // A type is no dependency on what runs.
    const wrong = edges.filter(
      ({ from, to, typeOnly }) => !typeOnly && heightOf(from) < heightOf(to),
    );
    expect(wrong.map(line)).toEqual([]);
  });

  it.each([
    ["lib", LIB_ORDER],
    ["components", COMPONENT_ORDER],
  ] as const)("keep the areas of %s in their order", (layer, order) => {
    const place = new Map(
      order.flatMap((areas, i) => areas.map((area) => [`${layer}/${area}`, i])),
    );
    const inLayer = files.filter((file) => file.startsWith(`src/${layer}/`));
    expect(inLayer.filter((file) => !place.has(areaOf(file)))).toEqual([]);
    const wrong = edges.filter(({ from, to }) => {
      const [a, b] = [areaOf(from), areaOf(to)];
      if (a === b || !place.has(a) || !place.has(b)) return false;
      return place.get(b)! === place.get(a)!
        ? !BESIDE[a]?.includes(b)
        : place.get(b)! > place.get(a)!;
    });
    expect(wrong.map(line)).toEqual([]);
  });

  it("has no circle of files", () => {
    const next = new Map(
      files.map((file) => [
        file,
        importsOf(file)
          .filter((i) => !i.typeOnly)
          .map((i) => i.to),
      ]),
    );
    const done = new Set<string>();
    const circles: string[] = [];
    const walk = (file: string, trail: string[]) => {
      if (trail.includes(file)) {
        circles.push([...trail.slice(trail.indexOf(file)), file].join(" → "));
        return;
      }
      if (done.has(file)) return;
      for (const to of next.get(file) ?? []) walk(to, [...trail, file]);
      done.add(file);
    };
    for (const file of files) walk(file, []);
    expect(circles).toEqual([]);
  });
});

describe("the database", () => {
  /** Reads their own session and roster row in the browser, held back by Row Level Security. */
  const IN_THE_BROWSER = ["src/lib/auth/member.ts"];

  it("is asked by repositories alone", () => {
    const asking = files.filter(
      (file) =>
        /\.(from|rpc)\(\s*(["'`]|name\b)/.test(text.get(file)!.replace(/Array\.from\(/g, "")) &&
        !/class \w+ extends (Public)?Repository\b/.test(text.get(file)!) &&
        !IN_THE_BROWSER.includes(file),
    );
    expect(asking).toEqual([]);
  });

  it("is opened with the server's rights in one place", () => {
    const opening = files.filter((file) => /createAdminClient\(/.test(text.get(file)!));
    expect(opening.sort()).toEqual([
      "src/lib/supabase/admin-client.ts",
      "src/lib/supabase/repository.ts",
    ]);
  });
});

describe("a Server Action", () => {
  it.each(files.filter((file) => file.startsWith("src/actions/")))(
    "in %s names its caller",
    (file) => {
      const code = text.get(file)!;
      const actions = code.match(/^export async function \w+/gm)?.length ?? 0;
      const run = code.match(/\b(runAction|adminAction|\w+Action)\(/g)?.length ?? 0;
      expect(run).toBeGreaterThanOrEqual(actions > 0 ? 1 : 0);
      expect(code).not.toMatch(/\bcatch\s*\(\s*error\s*\)/);
    },
  );
});
