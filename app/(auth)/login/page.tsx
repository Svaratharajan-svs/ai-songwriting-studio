import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { AuthForm } from "@/components/auth/auth-form";
export default async function LoginPage() {
  if (await getSessionUser()) redirect("/dashboard");
  return (
    <main className="auth-shell">
      <div className="auth-card">
        <Link className="brand" href="/">
          ✦ Songcraft
        </Link>
        <span className="eyebrow">WELCOME BACK</span>
        <h1>Make something worth singing.</h1>
        <p className="muted">Log in to continue your songwriting session.</p>
        <AuthForm mode="login" />
        <p className="muted small">
          New to Songcraft? <Link href="/register">Create an account</Link>
        </p>
      </div>
    </main>
  );
}
