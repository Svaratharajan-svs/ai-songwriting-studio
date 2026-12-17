import { z } from "zod";

export const genres = [
  "Pop",
  "Rap",
  "Rock",
  "R&B",
  "Jazz",
  "Classical",
  "Electronic",
  "Country",
  "Folk",
  "Reggae",
  "Metal",
  "Indie",
] as const;
export const moods = [
  "Happy",
  "Sad",
  "Romantic",
  "Energetic",
  "Nostalgic",
  "Hopeful",
  "Melancholic",
  "Dreamy",
  "Aggressive",
  "Peaceful",
] as const;
export const languages = [
  "English",
  "Sinhala",
  "Tamil",
  "Spanish",
  "French",
  "Japanese",
  "Korean",
  "Hindi",
  "Other",
] as const;
export const instruments = [
  "Piano",
  "Acoustic guitar",
  "Electric guitar",
  "Bass",
  "Drums",
  "Strings",
  "Synthesizer",
  "Flute",
  "Violin",
  "Saxophone",
  "Percussion",
] as const;
export const vocalStyles = [
  "Male",
  "Female",
  "Duet",
  "Choir",
  "Instrumental",
  "Spoken word",
  "Any",
] as const;
export const tempos = ["Slow", "Moderate", "Fast", "Very fast"] as const;

const common = {
  topic: z.string().trim().min(5).max(500),
  genre: z.enum(genres),
  mood: z.enum(moods),
};
export const lyricsSchema = z
  .object({
    ...common,
    language: z.enum(languages),
  })
  .strict();

export const musicPromptSchema = z
  .object({
    idea: z.string().trim().min(5).max(500),
    genre: z.enum(genres),
    mood: z.enum(moods),
    instruments: z.array(z.enum(instruments)).min(1).max(6),
    vocalStyle: z.enum(vocalStyles),
    tempo: z.enum(tempos),
  })
  .strict();

export type LyricsInput = z.infer<typeof lyricsSchema>;
export type MusicPromptInput = z.infer<typeof musicPromptSchema>;

export function validateRequestSize(raw: string, maxBytes = 8_192): boolean {
  return Buffer.byteLength(raw, "utf8") <= maxBytes;
}
