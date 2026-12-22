import { pbkdf2Sync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
export function database(extra = []) {
  const db = new DatabaseSync(":memory:");
  for (const file of [
    new URL("../migrations/0001_meter.sql", import.meta.url),
    new URL("../migrations/0002_sessions.sql", import.meta.url),
    new URL("../migrations/0003_retained.sql", import.meta.url),
    ...extra,
  ])
    db.exec(readFileSync(file, "utf8"));
  return {
    prepare(sql) {
      const stmt = db.prepare(sql);
      let args = [];
      return {
        bind(...values) {
          args = values;
          return this;
        },
        first(key) {
          const result = stmt.get(...args);
          return (key ? result?.[key] : result) ?? null;
        },
        run() {
          return { meta: stmt.run(...args) };
        },
        all() {
          return { results: stmt.all(...args) };
        },
      };
    },
    batch(statements) {
      return statements.map((s) => s.all());
    },
  };
}
export function client(worker, env, token) {
  return async (path, method = "GET", body, status = 200, headers = {}) => {
    const url = new URL(path, env.APP_ORIGIN);
    const req = new Request(url, {
      method,
      body: JSON.stringify(body),
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        "User-Agent": "Example browser",
        ...headers,
      },
    });
    const tasks = [];
    const res = await worker.fetch(req, env, {
      waitUntil(p) {
        tasks.push(p);
      },
    });
    await Promise.all(tasks);
    assert.equal(res.status, status, path + " " + res.status);
    return res.headers.get("content-type")?.includes("json") ? res.json() : res;
  };
}

// Exercise the HTTP surface without an agent bearer token.
export function dashboard(worker, env, workspace = "default") {
  const email = "person@example.test",
    password = "example-only";
  const salt = "a".repeat(32);
  const account = {
    email,
    workspace,
    salt,
    hash: pbkdf2Sync(password, salt, 100000, 32, "sha256").toString("hex"),
  };
  env.DASHBOARD_USERS = JSON.stringify([account]);
  const fetchPage = (path, method = "GET", body, headers = {}) =>
    worker.fetch(
      new Request(env.APP_ORIGIN + path, {
        method,
        headers: {
          "X-Meter-UI": "1",
          Origin: env.APP_ORIGIN,
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify(body),
      }),
      env,
      {},
    );
  return { fetchPage, account, credentials: { email, password } };
}
