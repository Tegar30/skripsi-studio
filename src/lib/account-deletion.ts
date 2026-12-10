/** Ordered row deletion used by DELETE /api/account (pure, testable). */
export const ACCOUNT_SCOPED_TABLES = [
  { table: "user_api_providers", column: "user_id" },
  { table: "user_account_settings", column: "user_id" },
  { table: "writing_guidelines", column: "user_id" },
  { table: "profiles", column: "id" },
  { table: "projects", column: "user_id" },
] as const;

type Deleter = {
  from: (table: string) => {
    delete: () => {
      eq: (column: string, value: string) => PromiseLike<unknown>;
    };
  };
};

export async function deleteAccountRows(client: Deleter, userId: string) {
  const results: Array<{ table: string; ok: boolean; error?: string }> = [];
  for (const { table, column } of ACCOUNT_SCOPED_TABLES) {
    const { error } = (await client
      .from(table)
      .delete()
      .eq(column, userId)) as {
      error?: { message?: string } | null;
    };
    results.push(
      error
        ? { table, ok: false, error: error.message ?? "unknown" }
        : { table, ok: true }
    );
  }
  return results;
}
