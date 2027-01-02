import { expect, it } from "vitest";
import { createHash } from "node:crypto";
import { MIGRATIONS } from "../src/db.ts";

// A database online only remembers how many of these it has run, so one that has shipped can't change or move.
// When you add one at the end of MIGRATIONS, add the hash this test prints for it at the end.
const SHIPPED: string[] = ["b38878975b9a", "cb1fb8dacbff", "e5409c855c8b", "47b45d4341ef", "7330f4cac3ac", "7fc892b76706", "37e2230e4650", "3c2e807f0a44", "e42ba92b7b57", "697dade7608b", "c69de6e044d3", "264c64520eed", "ae2038e771b7", "9d2c49787277", "a840b4f3c6d4", "5a2e3dcca429", "28027c412f37", "3243e68678b0", "b9cdafc73918", "bb719c6e741d", "20712a2003ba", "7e4213c5a0e1", "07dfa68ec896", "5c818844fa0c", "3b0fd139a250", "f7cda180193b", "5fdaf13af9c6", "72505ffb9f5d", "6f94a199dccf", "a0b61b67f28b", "86f4e790d675", "e7823d92542e", "b3324afcf220", "08d29ef53960", "89892d1a9f46", "db066697fed8", "3b3e2b29022b", "fa6f3fa36ad9", "dac042229ce6", "5ee09d00590e", "0e207e5b73c7"];

it("keeps every shipped migration as it was", () => {
  const now = MIGRATIONS.map((m) => createHash("sha256").update(m.replace(/\s+/g, " ").trim()).digest("hex").slice(0, 12));
  expect(now).toEqual(SHIPPED);
});
