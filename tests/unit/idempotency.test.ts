import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
describe("request fingerprint", () => {
  it("is stable for the same generation payload and differs by operation", () => {
    const hash = (type: string, input: object) => createHash("sha256").update(JSON.stringify({ type, input })).digest("hex");
    const input = { topic: "A song about home", genre: "Pop" };
    expect(hash("lyrics", input)).toBe(hash("lyrics", input));
    expect(hash("lyrics", input)).not.toBe(hash("music_prompt", input));
  });
});
