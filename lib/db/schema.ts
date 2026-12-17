import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  integer,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const generationTypeEnum = pgEnum("generation_type", [
  "lyrics",
  "music_prompt",
]);
export const attemptStatusEnum = pgEnum("attempt_status", [
  "PENDING",
  "RESERVED",
  "GENERATING",
  "SUCCEEDED",
  "FAILED",
  "REFUNDED",
  "REJECTED",
  "UNKNOWN",
]);
export const creditTransactionTypeEnum = pgEnum("credit_transaction_type", [
  "INITIAL_GRANT",
  "RESERVATION",
  "FINALIZED",
  "REFUND",
]);

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 254 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("sessions_user_id_idx").on(t.userId),
    index("sessions_expiry_idx").on(t.expiresAt),
  ],
);

export const userCredits = pgTable(
  "user_credits",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    balance: integer("balance").notNull().default(10),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [check("user_credits_nonnegative", sql`${t.balance} >= 0`)],
);

export const generationAttempts = pgTable(
  "generation_attempts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    generationType: generationTypeEnum("generation_type").notNull(),
    creditCost: integer("credit_cost").notNull(),
    status: attemptStatusEnum("status").notNull().default("PENDING"),
    idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull(),
    requestHash: varchar("request_hash", { length: 64 }).notNull(),
    providerRequestId: varchar("provider_request_id", { length: 255 }),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    reservedAt: timestamp("reserved_at", { withTimezone: true }),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("generation_attempts_user_idempotency_idx").on(
      t.userId,
      t.idempotencyKey,
    ),
    index("generation_attempts_user_created_idx").on(t.userId, t.createdAt),
    index("generation_attempts_status_lease_idx").on(
      t.status,
      t.leaseExpiresAt,
    ),
    check("generation_attempts_cost_positive", sql`${t.creditCost} > 0`),
  ],
);

export const generations = pgTable(
  "generations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    attemptId: uuid("attempt_id")
      .notNull()
      .unique()
      .references(() => generationAttempts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    generationType: generationTypeEnum("generation_type").notNull(),
    inputData: jsonb("input_data").notNull(),
    generatedContent: text("generated_content").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("generations_user_created_idx").on(t.userId, t.createdAt)],
);

export const creditTransactions = pgTable(
  "credit_transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    generationAttemptId: uuid("generation_attempt_id").references(
      () => generationAttempts.id,
      { onDelete: "cascade" },
    ),
    transactionType: creditTransactionTypeEnum("transaction_type").notNull(),
    amount: integer("amount").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("credit_transactions_user_created_idx").on(t.userId, t.createdAt),
    uniqueIndex("credit_transactions_attempt_type_idx").on(
      t.generationAttemptId,
      t.transactionType,
    ),
  ],
);

export const userRateLimits = pgTable(
  "user_rate_limits",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    requestCount: integer("request_count").notNull().default(0),
  },
  (t) => [
    uniqueIndex("user_rate_limits_user_window_idx").on(t.userId, t.windowStart),
  ],
);
