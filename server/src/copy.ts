// Makes a clean copy of the database beside it, safe while people are using the app: node server/src/copy.ts
import { DatabaseSync } from "node:sqlite";
import { rmSync } from "node:fs";

const path = process.env.DATABASE_PATH ?? "./data/trips.db";
const copy = path.replace(/\.db$/, "") + "-copy.db";
rmSync(copy, { force: true });
new DatabaseSync(path).prepare("VACUUM INTO ?").run(copy);
console.log(copy);
