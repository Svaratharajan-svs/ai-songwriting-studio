import { defineConfig } from "drizzle-kit";
import "dotenv/config";

if (!process.env.DIRECT_URL) {
  throw new Error("DIRECT_URL is required");
}

export default defineConfig({
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DIRECT_URL,
  },
});