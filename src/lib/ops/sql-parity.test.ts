import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { catalog, POSITIONS } from "@aiku/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { ACCESS_NAMES } from "@/lib/access/rights";
import { ATTENDANCE_LABELS, type SessionKind } from "@/lib/activity/calendar";
import { APPLICATION_QUESTIONS, QUESTION_NAMES } from "@/lib/aikuthons/juniorthon";
import { emailToLoginId, loginIdToEmail } from "@/lib/auth/login-id";
import { accessOfTitle } from "@/lib/members/access";
import { isOb, needsPin, ROSTER_GRADE_LABELS, ROSTER_GRADES } from "@/lib/members/grades";
import {
  isDepartmentMember,
  POSITION_CODES,
  POSITION_TITLES,
  positionCode,
} from "@/lib/members/positions";
import { RETAKE_THRESHOLD } from "@/lib/points/rules";
import { HANDOVER_DAYS, RECRUITING_DAYS } from "@/lib/recruitment/official-days";
import { pointsPeriod, type SeasonTerm } from "@/lib/seasons/name";
import { IMAGE_EXTENSIONS, PRESENTATION_EXTENSIONS } from "@/lib/storage/keys";
import { MEETINGS } from "@/lib/studio/meetings";
import { TALK_LIMITS } from "@/lib/studio/session-page";

/**
 * A few rules are written twice, in the site's TypeScript and in the database's
 * functions, because each needs them without asking the other. These tests read the
 * newest definition in the migrations and fail when the two say different things.
 */
const DIR = "supabase/migrations";
const migrations = readdirSync(DIR)
  .filter((file) => file.endsWith(".sql"))
  .sort()
  .map((file) => readFileSync(join(DIR, file), "utf8"));

/** The body of a function as the last migration that defines it whole left it. */
function sqlFunction(name: string): string {
  const start = new RegExp(
    `^create (?:or replace )?function ${name.replace(".", "\\.")}\\(`,
    "gim",
  );
  let body: string | undefined;
  for (const sql of migrations) {
    for (const match of sql.matchAll(start)) {
      const quoted = /\bas (\$\w*\$)([\s\S]*?)\1/.exec(sql.slice(match.index));
      body = quoted?.[2] ?? body;
    }
  }
  if (body === undefined) throw new Error(`no migration defines ${name}`);
  return body;
}

/** The text in single quotes, in order. */
const quoted = (sql: string) => [...sql.matchAll(/'([^']*)'/g)].map((match) => match[1]);

/** jsonb_build_object('key', 'value', …) as an object. */
function builtObject(sql: string): Record<string, string> {
  const words = quoted(sql);
  return Object.fromEntries(
    Array.from({ length: words.length / 2 }, (_, i) => [words[2 * i], words[2 * i + 1]]),
  );
}

/** The rows of public.positions: each position's code and title, the right it brings, and whether it is an officer's. */
const POSITION_ROWS = migrations.flatMap((sql) =>
  [...sql.matchAll(/insert into public\.positions\b[^;]*/g)].flatMap(([statement]) =>
    [...statement.matchAll(/\('(\w+)', '([^']+)', (?:null|'(\w+)'), (true|false), \d+\)/g)].map(
      ([, code, title, level, officer]) => ({
        code,
        title,
        level: level ?? null,
        officer: officer === "true",
      }),
    ),
  ),
);

/** ops.terms(): the English term of every position, grade and right, with what it is called. */
const TERMS = [
  ...POSITION_ROWS.map(({ code, title }) => ({ kind: "position", code, label: title })),
  ...[...sqlFunction("ops.terms").matchAll(/\('(\w+)', '(\w+)', '([^']+)'\)/g)].map(
    ([, kind, code, label]) => ({ kind, code, label }),
  ),
];
const terms = (kind: string) =>
  Object.fromEntries(TERMS.filter((term) => term.kind === kind).map((t) => [t.code, t.label]));

/** The JSON Schema of one argument of an operation. */
function argument(operation: string, name: string) {
  const op = catalog.find((entry) => entry.name === operation)!;
  const schema = z.toJSONSchema(op.input, { io: "input" }) as {
    properties: Record<string, Record<string, unknown>>;
  };
  return schema.properties[name];
}

describe("the site and the commands agree on", () => {
  it("the answers of a JUNIORTHON application", () => {
    const shape: Record<string, unknown> = catalog.find((op) => op.name === "aikuthons.apply")!
      .input.shape;
    for (const question of QUESTION_NAMES) {
      const choices = APPLICATION_QUESTIONS[question].choices.map(([value]) => value);
      if (question === "school_year") {
        const year = shape[question] as z.ZodType;
        expect(choices.filter((value) => year.safeParse(Number(value)).success)).toEqual(choices);
        expect(year.safeParse(choices.length + 1).success).toBe(false);
      } else {
        const field = shape[question] as z.ZodOptional<z.ZodEnum>;
        expect(field.unwrap().options).toEqual(choices);
      }
    }
  });
});

describe("the site and the database agree on", () => {
  it("the total that means 재이수", () => {
    const [, threshold] = /select\s+(-?[\d.]+)/.exec(sqlFunction("ops.retake_threshold"))!;
    expect(Number(threshold)).toBe(RETAKE_THRESHOLD);
  });

  it("which two seasons are counted together", () => {
    const body = sqlFunction("ops.points_period");
    // case when term in (…) then array[yy || '-겨울', …] else array[yy || '-여름', …] end
    const [, terms, first, second] =
      /in \(([^)]*)\)\s*then array\[([^\]]*)\]\s*else array\[([^\]]*)\]/.exec(body)!;
    const seasons = (term: SeasonTerm) =>
      quoted(quoted(terms).includes(term) ? first : second).map((word) => `26${word}`);
    for (const term of ["winter", "1", "summer", "2"] as const) {
      expect(seasons(term), term).toEqual([...pointsPeriod(2026, term).seasons]);
    }
  });

  it("the names of the attendance statuses", () => {
    const labels = builtObject(sqlFunction("ops.attendance_status_labels"));
    expect(labels).toEqual(ATTENDANCE_LABELS);
    expect([...(argument("attendance.set", "status").enum as string[])].sort()).toEqual(
      Object.keys(labels).sort(),
    );
  });

  it("the address an AIKU ID is kept under", () => {
    const domain = loginIdToEmail("someone").split("@")[1];
    const written = migrations.flatMap((sql) =>
      [...sql.matchAll(/@([\w.-]*aiku-page[\w.-]*)/g)].map((match) => match[1]),
    );
    expect(written.length).toBeGreaterThan(0);
    expect([...new Set(written)]).toEqual([domain]);
    expect(emailToLoginId(`someone@${written[0]}`)).toBe("someone");
  });

  it("how long a talk's title and keywords may be", () => {
    const [, title] = /char_length\(value\) > (\d+)/.exec(sqlFunction("ops.talk_title"))!;
    const keywords = sqlFunction("ops.talk_keywords");
    const [, keyword] = /char_length\(k\) > (\d+)/.exec(keywords)!;
    const [, count] = /cardinality\(kept\) > (\d+)/.exec(keywords)!;
    expect({
      title: Number(title),
      keyword: Number(keyword),
      keywords: Number(count),
    }).toEqual(TALK_LIMITS);

    expect(argument("talks.add", "title").maxLength).toBe(TALK_LIMITS.title);
    const [list] = argument("talks.add", "keywords").anyOf as {
      maxItems: number;
      items: { maxLength: number };
    }[];
    expect(list.maxItems).toBe(TALK_LIMITS.keywords);
    expect(list.items.maxLength).toBe(TALK_LIMITS.keyword);
  });

  it("the one English term of every position, grade and right", () => {
    expect(new Set(TERMS.map(({ code }) => code)).size).toBe(TERMS.length);
    expect(terms("position")).toEqual(
      Object.fromEntries(Object.entries(POSITION_CODES).map(([title, code]) => [code, title])),
    );
    expect(terms("grade")).toEqual(ROSTER_GRADE_LABELS);
    expect(terms("access")).toEqual(ACCESS_NAMES);

    const { root, ...given } = terms("access");
    const accepted = (operation: string, name: string) =>
      [...(argument(operation, name).enum as string[])].sort();
    // A position's `title` is a pattern and no list, since it may carry the generation: president:9.
    expect([...POSITIONS].sort()).toEqual(Object.keys(terms("position")).sort());
    const title = new RegExp(argument("positions.set", "title").pattern as string);
    for (const position of POSITION_TITLES) expect(positionCode(position, 9)).toMatch(title);
    expect(accepted("members.update", "set_grade")).toEqual(Object.keys(terms("grade")).sort());
    expect(accepted("access.set", "level")).toEqual(Object.keys(given).sort());
    expect(accepted("access.list", "level")).toEqual(Object.keys({ root, ...given }).sort());
  });

  it("the order of the positions, the right each brings and whose they are", () => {
    expect(POSITION_ROWS.map(({ title }) => title)).toEqual([...POSITION_TITLES]);
    for (const { title, level, officer } of POSITION_ROWS) {
      expect(accessOfTitle(title), title).toBe(level);
      expect(isDepartmentMember(title), title).toBe(!officer);
    }
  });

  it("the grade that has to be pinned to stay", () => {
    // settled_grade's own words, for everyone from the newest generation to three behind it.
    expect(sqlFunction("public.settled_grade").replace(/\s+/g, " ").trim()).toBe(
      "select case when p_grade not in ('junior', 'senior') then p_grade " +
        "when p_age >= 2 then case when p_stays then 'active_ob' else 'ob' end when p_age = 1 then 'senior' else p_grade end",
    );
    const settled = (grade: string, age: number) =>
      isOb(grade) ? grade : age >= 2 ? "ob" : age === 1 ? "senior" : grade;
    for (const grade of ROSTER_GRADES)
      for (const age of [-1, 0, 1, 2, 3])
        expect(needsPin(grade, 9 - age, 9), `${grade} ${age}`).toBe(settled(grade, age) !== grade);
  });

  it("the weekdays each program meets on", () => {
    const rows = migrations.flatMap((sql) =>
      [...sql.matchAll(/insert into public\.session_kind_days\b[^;]*/g)].flatMap(([statement]) =>
        [...statement.matchAll(/\('(\w+)', (true|false), (\d)\)/g)].map(
          ([, kind, vacation, day]) => `${kind} ${vacation} ${"월화수목금토일"[Number(day) - 1]}`,
        ),
      ),
    );
    const said = (kind: string, vacation: { days: readonly string[] }, term = vacation) => [
      ...vacation.days.map((day) => `${kind} true ${day}`),
      ...term.days.map((day) => `${kind} false ${day}`),
    ];
    expect(rows.sort()).toEqual(
      [
        ...said("deepintodeep", MEETINGS.deepIntoDeep),
        ...said("juniormomentum", MEETINGS.juniorMomentum),
        ...said("momentum", MEETINGS.seniorMomentumVacation, MEETINGS.seniorMomentum),
        ...said("seminar", MEETINGS.seminar),
      ].sort(),
    );
  });

  it("the one name of every official day", () => {
    const rows = migrations.flatMap((sql) =>
      [...sql.matchAll(/insert into public\.official_days\b[^;]*/g)].flatMap(([statement]) => [
        ...statement.matchAll(/\('(\w+)', '([^']+)', (null|'\w+')/g),
      ]),
    );
    const named = Object.fromEntries(rows.map(([, code, label]) => [code, label]));
    expect(named).toMatchObject({ ...RECRUITING_DAYS, ...HANDOVER_DAYS });
    // Entered with a round are its own days; those worked out are no argument of it.
    const days = ["recruitments.add", "recruitments.update"].map((operation) => {
      const op = catalog.find((entry) => entry.name === operation)!;
      const { properties } = z.toJSONSchema(op.input, { io: "input" });
      return Object.keys(properties!).filter((name) => name.endsWith("_day"));
    });
    expect(days).toEqual([Object.keys(RECRUITING_DAYS), Object.keys(RECRUITING_DAYS)]);
    const described = catalog.find((op) => op.name === "days.list")!.summary;
    for (const code of Object.keys(named)) expect(described, code).toContain(code);
  });

  it("the kinds of calendar entry", () => {
    // Every key is needed, so a kind missing from or added to SessionKind does not compile.
    const site: Record<SessionKind, true> = {
      deepintodeep: true,
      juniormomentum: true,
      momentum: true,
      seminar: true,
      networkingday: true,
      ot: true,
      mt: true,
      hyskai: true,
      invitedtalk: true,
      homecoming: true,
      juniorthon: true,
      aikuthon: true,
      jointcontest: true,
      conference: true,
      afterparty: true,
      academic: true,
      holiday: true,
      notice: true,
    };
    // Rows added, renamed and removed by the migrations, in order.
    const stored = new Set<string>();
    for (const sql of migrations) {
      const statements = sql.replace(/--.*$/gm, "").split(";");
      for (const statement of statements) {
        if (/insert into public\.session_kinds\b/.test(statement)) {
          for (const [, code] of statement.matchAll(/\(\s*'([a-z]+)'/g)) stored.add(code);
        }
        const renamed =
          /update public\.session_kinds\b.*\bset code = '([a-z]+)'[\s\S]*where code = '([a-z]+)'/.exec(
            statement,
          );
        if (renamed && stored.delete(renamed[2])) stored.add(renamed[1]);
        if (/delete from public\.session_kinds\b/.test(statement)) {
          for (const code of quoted(statement)) stored.delete(code);
        }
      }
    }
    expect([...stored].sort()).toEqual(Object.keys(site).sort());
    const described = String(argument("sessions.add", "kind").description);
    for (const code of stored) expect(described, code).toMatch(new RegExp(`\\b${code}\\b`));
  });

  it("which files may be uploaded", () => {
    const body = sqlFunction("ops.upload_extensions");
    const kinds = [...body.matchAll(/when '(\w+)' then array\[([^\]]*)\]/g)].map(
      ([, kind, list]) => [kind, quoted(list)],
    );
    expect(Object.fromEntries(kinds)).toEqual({
      pdf: [...PRESENTATION_EXTENSIONS],
      image: [...IMAGE_EXTENSIONS],
    });
  });
});
