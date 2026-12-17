import postgres from "postgres";
import 'dotenv/config'
const attemptId = process.argv[2];
if (!attemptId || process.env.CONFIRM_REFUND_UNKNOWN !== "YES") {
  console.error("Usage: CONFIRM_REFUND_UNKNOWN=YES npm run reconcile:unknown -- <attempt-uuid>");
  console.error("Only run after verifying in the provider console that the request definitely failed.");
  process.exit(2);
}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const client = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
try {
  await client.begin(async tx => {
    const [attempt] = await tx`
      SELECT id, user_id, credit_cost, status FROM generation_attempts
      WHERE id = ${attemptId}::uuid FOR UPDATE
    `;
    if (!attempt || attempt.status !== "UNKNOWN") throw new Error("Attempt does not exist or is not UNKNOWN.");
    const changed = await tx`
      UPDATE generation_attempts SET status = 'REFUNDED',
        error_message = 'Operator reconciled: provider confirmed request failed.',
        updated_at = now(), lease_expires_at = NULL
      WHERE id = ${attemptId}::uuid AND status = 'UNKNOWN' RETURNING id
    `;
    if (changed.length !== 1) throw new Error("Attempt state changed; no refund applied.");
    await tx`
      UPDATE user_credits SET balance = balance + ${attempt.credit_cost}, updated_at = now()
      WHERE user_id = ${attempt.user_id}
    `;
    await tx`
      INSERT INTO credit_transactions (user_id, generation_attempt_id, transaction_type, amount)
      VALUES (${attempt.user_id}, ${attemptId}::uuid, 'REFUND', ${attempt.credit_cost})
      ON CONFLICT (generation_attempt_id, transaction_type) DO NOTHING
    `;
  });
  console.log("Unknown attempt reconciled and refunded.");
} catch (error) {
  console.error(error instanceof Error ? error.message : "Reconciliation failed");
  process.exitCode = 1;
} finally { await client.end(); }
