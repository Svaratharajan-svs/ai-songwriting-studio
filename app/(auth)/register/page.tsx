import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { AuthForm } from "@/components/auth/auth-form";
export default async function RegisterPage() {
  if (await getSessionUser()) redirect("/dashboard");
  return (
    <main className="auth-shell">
      <div className="auth-card">
        <Link className="brand" href="/">
          ✦ Songcraft
        </Link>
        <span className="eyebrow">START CREATING</span>
        <h1>Your next song starts here.</h1>
        <p className="muted">Create an account and get 10 starter credits.</p>
        <AuthForm mode="register" />
        <p className="muted small">
          Already have an account? <Link href="/login">Log in</Link>
        </p>
      </div>
    </main>
  );
}
