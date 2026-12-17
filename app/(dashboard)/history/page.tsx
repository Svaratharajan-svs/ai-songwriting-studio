import { desc, eq } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { generations } from "@/lib/db/schema";
export default async function HistoryPage() {
  const userId = (await getSessionUser())!;
  const rows = await db
    .select()
    .from(generations)
    .where(eq(generations.userId, userId))
    .orderBy(desc(generations.createdAt))
    .limit(100);
  return (
    <>
      <div className="page-heading">
        <span className="eyebrow">YOUR LIBRARY</span>
        <h1>Generation history</h1>
        <p>Everything you have created, saved in one place.</p>
      </div>
      {rows.length ? (
        <div className="history-list large">
          {rows.map((g) => (
            <article className="history-entry" key={g.id}>
              <div className="section-heading">
                <div>
                  <span className="eyebrow">
                    {g.generationType === "lyrics" ? "LYRICS" : "MUSIC PROMPT"}
                  </span>
                  <h2>
                    {g.generationType === "lyrics"
                      ? "Song lyrics"
                      : "Production prompt"}
                  </h2>
                </div>
                <time className="muted small">
                  {new Date(g.createdAt).toLocaleString()}
                </time>
              </div>
              <details>
                <summary>View generated content</summary>
                <pre className="result">{g.generatedContent}</pre>
              </details>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-inline">
          No generations yet. Your next idea belongs here.
        </div>
      )}
    </>
  );
}
