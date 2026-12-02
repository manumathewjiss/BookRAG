"use client";

import Link from "next/link";
import { useAuth } from "@/lib/auth/AuthProvider";
import { GuestAccessButton } from "@/components/GuestAccessButton";
import { isSupabaseConfigured } from "@/lib/config";

export default function HomePage() {
  const { session, loading } = useAuth();
  const destination = session ? "/library" : "/signup";
  const actionLabel = session ? "Open my library" : "Create an account";
  const guestAvailable = isSupabaseConfigured();

  return (
    <div className="landing">
      <header className="landing-header">
        <Link className="landing-brand" href="/" aria-label="PagesQ home">Pages<span>Q</span></Link>
        <nav aria-label="Account">
          {!loading && <Link className="landing-signin" href={session ? "/library" : "/login"}>{session ? "My library" : "Sign in"}</Link>}
        </nav>
      </header>

      <main className="landing-main">
        <section className="landing-hero" aria-labelledby="landing-title">
          <div className="landing-copy">
            <p className="landing-kicker"><span aria-hidden="true" /> Every PDF has a conversation waiting to happen</p>
            <h1 id="landing-title">Ask your PDF.<br /><em>See the page.</em></h1>
            <p className="landing-intro">
              Turn your course material, books, and research PDFs into conversations.
              Ask questions, explore difficult ideas, and check each answer against the original page.
            </p>
            <div className="landing-actions">
              {!loading && session && <Link className="landing-primary" href={destination}>{actionLabel} <span aria-hidden="true">→</span></Link>}
              {!loading && !session && guestAvailable && <GuestAccessButton className="landing-primary" />}
              {!loading && !session && <Link className={guestAvailable ? "landing-secondary" : "landing-primary"} href={destination}>{actionLabel}{!guestAvailable && <span aria-hidden="true">→</span>}</Link>}
            </div>
            {!loading && !session && guestAvailable && <p className="landing-guest-note">No account needed. Your guest library stays in this browser.</p>}
            <p className="landing-assurance">Private documents. Answers you can check against the original page.</p>
          </div>
        </section>
      </main>

      <footer className="landing-footer"><span>PagesQ</span><span>Read closely. Ask freely. Verify the source.</span></footer>
    </div>
  );
}
