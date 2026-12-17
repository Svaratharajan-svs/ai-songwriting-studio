import postgres from "postgres";
import 'dotenv/config'
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const client = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
try {
  const recovered = await client.begin(async tx => {
    const stale = await tx`
      SELECT id, user_id, credit_cost FROM generation_attempts
      WHERE status = 'RESERVED' AND lease_expires_at < now()
      FOR UPDATE SKIP LOCKED
    `;
    for (const attempt of stale) {
      const changed = await tx`
        UPDATE generation_attempts SET status = 'REFUNDED',
          error_message = 'Recovered: reservation expired before provider call.',
          updated_at = now(), lease_expires_at = NULL
        WHERE id = ${attempt.id} AND status = 'RESERVED' RETURNING id
      `;
      if (!changed.length) continue;
      await tx`
        UPDATE user_credits SET balance = balance + ${attempt.credit_cost}, updated_at = now()
        WHERE user_id = ${attempt.user_id}
      `;
      await tx`
        INSERT INTO credit_transactions (user_id, generation_attempt_id, transaction_type, amount)
        VALUES (${attempt.user_id}, ${attempt.id}, 'REFUND', ${attempt.credit_cost})
        ON CONFLICT (generation_attempt_id, transaction_type) DO NOTHING
      `;
    }
    const staleGenerating = await tx`
      SELECT id FROM generation_attempts
      WHERE status = 'GENERATING' AND lease_expires_at < now()
      FOR UPDATE SKIP LOCKED
    `;
    for (const attempt of staleGenerating) {
      await tx`
        UPDATE generation_attempts SET status = 'UNKNOWN',
          error_message = 'Recovery: generation lease expired; provider outcome requires reconciliation.',
          updated_at = now()
        WHERE id = ${attempt.id} AND status = 'GENERATING'
      `;
    }
    return { reserved: stale.length, generating: staleGenerating.length };
  });
  console.log(`Refunded ${recovered.reserved} expired RESERVED attempts; marked ${recovered.generating} stale GENERATING attempts UNKNOWN without refund.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "Recovery failed");
  process.exitCode = 1;
} finally { await client.end(); }
