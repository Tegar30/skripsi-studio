import test from "node:test";
import assert from "node:assert/strict";
import {
  ACCOUNT_SCOPED_TABLES,
  deleteAccountRows,
} from "@/lib/account-deletion";

test("deleteAccountRows deletes every account table in dependency-safe order", async () => {
  const calls: Array<[string, string, string]> = [];
  const client = {
    from(table: string) {
      return {
        delete() {
          return {
            async eq(column: string, value: string) {
              calls.push([table, column, value]);
              return { error: null };
            },
          };
        },
      };
    },
  };

  const results = await deleteAccountRows(client, "user-1");

  assert.deepEqual(
    calls.map(([table]) => table),
    ACCOUNT_SCOPED_TABLES.map((t) => t.table)
  );
  assert.ok(calls.every(([, , value]) => value === "user-1"));
  assert.equal(calls.at(-1)?.[0], "projects");
  assert.ok(results.every((r) => r.ok));
});

test("deleteAccountRows reports failing tables without throwing", async () => {
  const client = {
    from(table: string) {
      return {
        delete() {
          return {
            async eq() {
              return table === "projects"
                ? { error: { message: "permission denied" } }
                : { error: null };
            },
          };
        },
      };
    },
  };

  const results = await deleteAccountRows(client, "user-1");
  const failed = results.find((r) => !r.ok);
  assert.equal(failed?.table, "projects");
  assert.match(failed?.error ?? "", /permission denied/);
});
