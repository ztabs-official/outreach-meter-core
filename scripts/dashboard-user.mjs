import { randomBytes, pbkdf2Sync } from "node:crypto";
const email = process.argv[2]?.trim().toLowerCase();
const workspace = process.argv[3] || "default";
if (
  !email ||
  email.length > 254 ||
  !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
  !/^[a-zA-Z0-9_-]{1,80}$/.test(workspace)
)
  throw Error("Usage: node scripts/dashboard-user.mjs EMAIL [WORKSPACE]");
const password = randomBytes(24).toString("base64url");
const salt = randomBytes(16).toString("hex");
const hash = pbkdf2Sync(password, salt, 100000, 32, "sha256").toString("hex");
console.error(
  "Store this password privately in your password manager:",
  password,
);
console.log(JSON.stringify([{ email, workspace, salt, hash }]));
