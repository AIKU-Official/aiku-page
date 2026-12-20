// Gives the aiku_agent role a fresh password on the LOCAL Supabase stack and writes
// the connection URL to .env.agent.local (gitignored), where aiku-mcp and the aiku
// command read it. Run with `pnpm db:agent:local` after `supabase migration up`.
//
// The server only ever sees a SCRAM-SHA-256 verifier, never the password itself,
// so it cannot end up in the database's logs. Nothing secret is printed. This
// script talks to the local container only; production gets its password from
// the owner.
import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const projectId = /^project_id\s*=\s*"([^"]+)"/m.exec(
  readFileSync("supabase/config.toml", "utf8"),
)?.[1];
if (!projectId) throw new Error("project_id not found in supabase/config.toml");

const password = randomBytes(32).toString("base64url");

// RFC 5802 / RFC 7677, in the form Postgres stores.
const iterations = 4096;
const salt = randomBytes(16);
const salted = pbkdf2Sync(password, salt, iterations, 32, "sha256");
const hmac = (key, text) => createHmac("sha256", key).update(text).digest();
const storedKey = createHash("sha256").update(hmac(salted, "Client Key")).digest();
const serverKey = hmac(salted, "Server Key");
const verifier = [
  `SCRAM-SHA-256$${iterations}:${salt.toString("base64")}`,
  `${storedKey.toString("base64")}:${serverKey.toString("base64")}`,
].join("$");

const result = spawnSync(
  "docker",
  [
    "exec",
    "-i",
    `supabase_db_${projectId}`,
    "psql",
    "-U",
    "postgres",
    "-q",
    "-v",
    "ON_ERROR_STOP=1",
  ],
  {
    input: `alter role aiku_agent password '${verifier}';\n`,
    stdio: ["pipe", "ignore", "inherit"],
  },
);
if (result.status !== 0) {
  console.error(
    "Could not set the password. Is the local stack running and the ops migration applied?",
  );
  process.exit(1);
}

writeFileSync(
  ".env.agent.local",
  [
    "# aiku_agent on the local Supabase stack. Written by `pnpm db:agent:local`; never commit.",
    `AIKU_AGENT_DB_URL=postgresql://aiku_agent:${password}@127.0.0.1:54322/postgres`,
    "",
  ].join("\n"),
  { mode: 0o600 },
);
console.log("aiku_agent has a new local password; the URL is in .env.agent.local.");
