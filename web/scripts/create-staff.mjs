#!/usr/bin/env node
/**
 * Creates a staff account for the self-hosted backend (Better Auth has self sign-up disabled).
 * Prints SQL; nothing is sent anywhere. No dependencies, so it runs inside the app container:
 *
 *   docker exec -i -e STAFF_PASSWORD app node scripts/create-staff.mjs \
 *     --email agent@example.com --name "Име Фамилия" --role agent \
 *   | docker exec -i postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"
 *
 * The password comes from STAFF_PASSWORD or the first line of stdin, never from argv
 * (argv ends up in shell history and `ps`). Only the scrypt hash is printed.
 * Hash format = Better Auth's (@better-auth/utils/password): hex(salt):hex(scrypt N=16384 r=16 p=1 dkLen=64).
 */
import { randomBytes, randomUUID, scrypt } from "node:crypto";
import { pathToFileURL } from "node:url";

const SCRYPT = { N: 16384, r: 16, p: 1, dkLen: 64 };
export const MIN_PASSWORD_LENGTH = 12;

export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  return new Promise((resolve, reject) => {
    scrypt(
      password.normalize("NFKC"),
      salt,
      SCRYPT.dkLen,
      { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: 128 * SCRYPT.N * SCRYPT.r * 2 },
      (err, key) => (err ? reject(err) : resolve(`${salt}:${key.toString("hex")}`)),
    );
  });
}

const literal = (value) => {
  if (value.includes("\0")) throw new Error("NUL characters are not allowed");
  return `'${value.replaceAll("'", "''")}'`;
};

export function validateInput({ email, name, role, password }) {
  const errors = [];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email ?? "")) errors.push("--email must be a valid e-mail");
  if (!name || name.length > 200) errors.push("--name is required (max 200 chars)");
  if (role !== "agent" && role !== "manager") errors.push("--role must be agent or manager");
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    errors.push(`password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  return errors;
}

export function buildStaffSql({ userId, accountId, email, name, role, passwordHash }) {
  const e = literal(email.trim().toLowerCase());
  return [
    "begin;",
    `insert into "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")`,
    `  values (${literal(userId)}, ${literal(name)}, ${e}, true, now(), now());`,
    `insert into "account" ("id", "accountId", "providerId", "userId", "password", "createdAt", "updatedAt")`,
    `  values (${literal(accountId)}, ${literal(userId)}, 'credential', ${literal(userId)}, ${literal(passwordHash)}, now(), now());`,
    `insert into public.support_staff (user_id, role, full_name) values (${literal(userId)}, ${literal(role)}, ${literal(name)});`,
    "commit;",
    "",
  ].join("\n");
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i]?.replace(/^--/, "");
    if (key) out[key] = argv[i + 1];
  }
  return out;
}

async function readFirstLine() {
  if (process.stdin.isTTY) process.stderr.write("Password (input is visible; prefer STAFF_PASSWORD): ");
  let data = "";
  for await (const chunk of process.stdin) {
    data += chunk;
    if (data.includes("\n")) break;
  }
  return data.split(/\r?\n/)[0];
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const password = process.env.STAFF_PASSWORD || (await readFirstLine());
  const input = { email: args.email, name: args.name, role: args.role ?? "agent", password };
  const errors = validateInput(input);
  if (errors.length) {
    process.stderr.write(`create-staff: ${errors.join("; ")}\n`);
    process.exit(1);
  }
  const passwordHash = await hashPassword(password);
  process.stdout.write(
    buildStaffSql({ ...input, userId: randomUUID(), accountId: randomUUID(), passwordHash }),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`create-staff: ${error.message}\n`);
    process.exit(1);
  });
}
