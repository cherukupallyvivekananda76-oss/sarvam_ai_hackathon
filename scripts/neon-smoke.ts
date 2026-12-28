import { randomUUID } from "node:crypto";

process.loadEnvFile(".env.local");
const base = process.env.SMOKE_URL || "http://127.0.0.1:3100";
const password = process.env.OWNER_PASSWORD;
if (!password) throw new Error("OWNER_PASSWORD is required");

async function main() {
  const unauthenticated = await fetch(`${base}/api/tasks`);
  if (unauthenticated.status !== 401) throw new Error("Owner route did not require authentication");

  const login = await fetch(`${base}/api/auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  if (!login.ok) throw new Error(`Owner login failed: ${login.status}`);
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  if (!cookie) throw new Error("Owner session cookie was not issued");

  const title = `Neon smoke ${randomUUID().slice(0, 8)}`;
  const create = await fetch(`${base}/api/tasks`, {
    method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ title, durationMinutes: 30, priority: "normal" }),
  });
  if (!create.ok) throw new Error(`Task write failed: ${create.status} ${(await create.text()).slice(0, 240)}`);
  const created = await create.json() as { task: { id: string } };

  const read = await fetch(`${base}/api/tasks`, { headers: { Cookie: cookie } });
  if (!read.ok) throw new Error(`Task read failed: ${read.status}`);
  const data = await read.json() as { tasks: { id: string; title: string }[] };
  if (!data.tasks.some((task) => task.id === created.task.id && task.title === title))
    throw new Error("Database-backed task was not returned");

  const complete = await fetch(`${base}/api/tasks/${created.task.id}`, {
    method: "PATCH", headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ status: "completed" }),
  });
  if (!complete.ok) throw new Error(`Task update failed: ${complete.status}`);
  console.log("Neon smoke passed: owner auth, task write, read, and update");
}

void main();
