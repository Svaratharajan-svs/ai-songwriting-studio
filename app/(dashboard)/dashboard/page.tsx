import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { generations } from "@/lib/db/schema";
export default async function DashboardPage() {
  const userId = (await getSessionUser())!;
  const recent = await db
    .select()
    .from(generations)
    .where(eq(generations.userId, userId))
    .orderBy(desc(generations.createdAt))
    .limit(4);
  return (
    <>
      <div className="hero">
        <span className="eyebrow">YOUR CREATIVE SPACE</span>
        <h1>Turn a spark into a song.</h1>
        <p>
          Start with an idea. Shape the words, find the sound, and make
          something yours.
        </p>
      </div>
      <div className="feature-grid">
        <Link className="feature-card" href="/lyrics">
          <span className="feature-icon">✎</span>
          <span className="eyebrow">5 CREDITS</span>
          <h2>Lyric generator</h2>
          <p>
            Build verses, a memorable chorus, and a bridge around your idea.
          </p>
          <span className="feature-link">Write lyrics ↗</span>
        </Link>
        <Link className="feature-card alt" href="/music-prompt">
          <span className="feature-icon">♫</span>
          <span className="eyebrow">2 CREDITS</span>
          <h2>Music prompt</h2>
          <p>
            Turn your sound, instruments, and energy into a production-ready
            prompt.
          </p>
          <span className="feature-link">Create a prompt ↗</span>
        </Link>
      </div>
      <section className="section-block">
        <div className="section-heading">
          <div>
            <span className="eyebrow">RECENT WORK</span>
            <h2>Your latest creations</h2>
          </div>
          <Link href="/history">View history ↗</Link>
        </div>
        {recent.length ? (
          <div className="history-list">
            {recent.map((g) => (
              <Link href={`/history`} className="history-item" key={g.id}>
                <span className="history-icon">
                  {g.generationType === "lyrics" ? "✎" : "♫"}
                </span>
                <span>
                  <strong>
                    {g.generationType === "lyrics"
                      ? "Song lyrics"
                      : "Music prompt"}
                  </strong>
                  <small>{new Date(g.createdAt).toLocaleString()}</small>
                </span>
                <span className="muted">Open →</span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="empty-inline">
            Your first creation is one idea away.
          </div>
        )}
      </section>
    </>
  );
}
