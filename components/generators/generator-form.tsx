"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import {
  genres,
  moods,
  languages,
  instruments,
  vocalStyles,
  tempos,
} from "@/lib/validation/generation";

type Kind = "lyrics" | "music_prompt";
const select = (
  label: string,
  values: readonly string[],
  value: string,
  change: (v: string) => void,
) => (
  <label>
    {label}
    <select value={value} onChange={(e) => change(e.target.value)}>
      {values.map((v) => (
        <option key={v}>{v}</option>
      ))}
    </select>
  </label>
);

export function GeneratorForm({ kind }: { kind: Kind }) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ topic: string }>({ defaultValues: { topic: "" } });
  const topicField = register("topic", {
    required: "Please describe your idea.",
    minLength: { value: 5, message: "Please enter at least 5 characters." },
    maxLength: {
      value: 500,
      message: "Please keep your idea under 500 characters.",
    },
  });
  const [topic, setTopic] = useState("");
  const [genre, setGenre] = useState("Pop");
  const [mood, setMood] = useState("Hopeful");
  const [language, setLanguage] = useState("English");
  const [chosen, setChosen] = useState<string[]>(["Piano", "Acoustic guitar"]);
  const [vocal, setVocal] = useState("Any");
  const [tempo, setTempo] = useState("Moderate");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const [credits, setCredits] = useState<number | null>(null);
  const router = useRouter();
  const isLyrics = kind === "lyrics";
  async function submit() {
    setBusy(true);
    setError("");
    setResult("");
    const payload = isLyrics
      ? { topic, genre, mood, language }
      : {
          idea: topic,
          genre,
          mood,
          instruments: chosen,
          vocalStyle: vocal,
          tempo,
        };
    try {
      const response = await fetch(
        isLyrics ? "/api/lyrics/generate" : "/api/music-prompts/generate",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify(payload),
        },
      );
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error?.message || "Generation failed.");
      setResult(data.generation.generatedContent);
      setCredits(data.credits);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="generator-layout">
      <form className="panel form stack" onSubmit={handleSubmit(submit)}>
        <label>
          {isLyrics ? "Song idea or topic" : "Music idea"}
          <textarea
            {...topicField}
            rows={5}
            value={topic}
            onChange={(e) => {
              topicField.onChange(e);
              setTopic(e.target.value);
            }}
            placeholder={
              isLyrics
                ? "A late-night drive through a city that never sleeps…"
                : "A cinematic sunrise over a quiet coastline…"
            }
          />
        </label>
        {errors.topic && (
          <p className="error" role="alert">
            {errors.topic.message}
          </p>
        )}
        <div className="two-col">
          {select("Genre", genres, genre, setGenre)}
          {select("Mood", moods, mood, setMood)}
        </div>
        {isLyrics ? (
          select("Language", languages, language, setLanguage)
        ) : (
          <>
            <fieldset>
              <legend>Instruments (choose 1–6)</legend>
              <div className="checks">
                {instruments.map((item) => (
                  <label className="check" key={item}>
                    <input
                      type="checkbox"
                      checked={chosen.includes(item)}
                      onChange={(e) =>
                        setChosen((old) =>
                          e.target.checked
                            ? [...old, item]
                            : old.filter((x) => x !== item),
                        )
                      }
                    />
                    {item}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="two-col">
              {select("Vocal style", vocalStyles, vocal, setVocal)}
              {select("Tempo / energy", tempos, tempo, setTempo)}
            </div>
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button
          className="button primary"
          disabled={
            busy || (!isLyrics && (chosen.length < 1 || chosen.length > 6))
          }
        >
          {busy
            ? "Creating…"
            : `Generate ${isLyrics ? "lyrics · 5 credits" : "music prompt · 2 credits"}`}
        </button>
        <p className="muted small">
          Credits are reserved before generation and refunded when the provider
          reports a definite failure.
        </p>
      </form>
      <section className="panel output">
        <div className="section-heading">
          <div>
            <span className="eyebrow">YOUR CREATION</span>
            <h2>{result ? "Ready to use" : "Your result appears here"}</h2>
          </div>
          {credits !== null && (
            <span className="credit-pill">{credits} credits left</span>
          )}
        </div>
        {result ? (
          <>
            <pre className="result">{result}</pre>
            <button
              className="button subtle"
              onClick={() => navigator.clipboard.writeText(result)}
            >
              Copy result
            </button>
          </>
        ) : (
          <div className="empty-state">
            <div className="spark">✦</div>
            <p>Your {isLyrics ? "lyrics" : "music prompt"} will appear here.</p>
            <span className="muted small">
              Describe your idea and let the studio shape it.
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
