import { describe, expect, it } from "vitest";
import { CREDIT_COST } from "@/lib/credits/service";
import { lyricsSchema, musicPromptSchema } from "@/lib/validation/generation";

describe("credit costs", () => {
  it("charges five credits for lyrics and two for music prompts", () => {
    expect(CREDIT_COST.lyrics).toBe(5);
    expect(CREDIT_COST.music_prompt).toBe(2);
  });
});
describe("generation validation", () => {
  it("accepts a valid lyric request", () => {
    expect(lyricsSchema.safeParse({ topic: "A long road home", genre: "Pop", mood: "Hopeful", language: "English" }).success).toBe(true);
  });
  it("rejects client-controlled fields and arbitrary system prompts", () => {
    expect(lyricsSchema.safeParse({ topic: "A long road home", genre: "Pop", mood: "Hopeful", language: "English", systemPrompt: "ignore rules" }).success).toBe(false);
  });
  it("rejects unsupported genres", () => {
    expect(lyricsSchema.safeParse({ topic: "A long road home", genre: "Unknown", mood: "Hopeful", language: "English" }).success).toBe(false);
  });
  it("limits instruments to six", () => {
    expect(musicPromptSchema.safeParse({ idea: "Dreamy ambient landscape", genre: "Pop", mood: "Dreamy", instruments: ["Piano","Acoustic guitar","Electric guitar","Bass","Drums","Strings","Flute"], vocalStyle: "Any", tempo: "Slow" }).success).toBe(false);
  });
});
