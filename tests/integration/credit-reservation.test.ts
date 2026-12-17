import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors/api-error";
import 'dotenv/config'
const enabled = Boolean(process.env.TEST_DATABASE_URL);
describe.skipIf(!enabled)("PostgreSQL credit reservation", () => {
  let db = null as unknown as typeof import("@/lib/db").db;
  let client = null as unknown as typeof import("@/lib/db").client;
  let users: typeof import("@/lib/db/schema").users;
  let userCredits: typeof import("@/lib/db/schema").userCredits;
  let reserveCredits: typeof import("@/lib/credits/service").reserveCredits;
  let refundGeneration: typeof import("@/lib/credits/service").refundGeneration;
  let testUserId = "";

  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    ({ db, client } = await import("@/lib/db"));
    ({ users, userCredits } = await import("@/lib/db/schema"));
    ({ reserveCredits, refundGeneration } = await import("@/lib/credits/service"));
    const [user] = await db.insert(users).values({ email: `credit-test-${crypto.randomUUID()}@example.test`, passwordHash: "test-only-hash" }).returning();
    testUserId = user.id;
    await db.insert(userCredits).values({ userId: testUserId, balance: 5 });
  });

  afterAll(async () => {
    if (testUserId) await db.delete(users).where((await import("drizzle-orm")).eq(users.id, testUserId));
    if (client) await client.end();
  });

  it("allows only one of two concurrent 5-credit reservations", async () => {
    const results = await Promise.allSettled([
      reserveCredits({ userId: testUserId, type: "lyrics", idempotencyKey: "concurrent-request-A", requestHash: "a".repeat(64) }),
      reserveCredits({ userId: testUserId, type: "lyrics", idempotencyKey: "concurrent-request-B", requestHash: "b".repeat(64) })
    ]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find(result => result.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(AppError);
    expect((rejected.reason as AppError).status).toBe(402);
  });

  it("does not reserve twice for the same idempotency key and refunds at most once", async () => {
    // Restore test balance for this independent assertion.
    await db.update(userCredits).set({ balance: 5 }).where((await import("drizzle-orm")).eq(userCredits.userId, testUserId));
    const first = await reserveCredits({ userId: testUserId, type: "lyrics", idempotencyKey: "idempotent-request-C", requestHash: "c".repeat(64) });
    const duplicate = await reserveCredits({ userId: testUserId, type: "lyrics", idempotencyKey: "idempotent-request-C", requestHash: "c".repeat(64) });
    expect(first.replay).toBe(false);
    expect(duplicate.replay).toBe(true);
    expect(await refundGeneration(first.attempt.id, testUserId, "test provider failure")).toBe(true);
    expect(await refundGeneration(first.attempt.id, testUserId, "duplicate refund")).toBe(false);
  });
});
