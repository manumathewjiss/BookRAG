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
            <div className="landing-hero-mark" aria-hidden="true">Q</div>
            <p className="landing-kicker">Conversational Intelligence · Knowledge without limits</p>
            <h1 id="landing-title">Every book has a<br /><em>conversation waiting to happen.</em></h1>
            <p className="landing-intro">
              Don&apos;t just read information. Interact with it. Ask questions about your books and documents,
              get answers based on their content, and explore the ideas inside them.
            </p>
            <div className="landing-actions">
              {!loading && session && <Link className="landing-primary" href={destination}>{actionLabel} <span aria-hidden="true">→</span></Link>}
              {!loading && !session && guestAvailable && <GuestAccessButton className="landing-primary" />}
              {!loading && !session && <Link className={guestAvailable ? "landing-secondary" : "landing-primary"} href={destination}>{actionLabel}{!guestAvailable && <span aria-hidden="true">→</span>}</Link>}
            </div>
            {!loading && !session && guestAvailable && <p className="landing-guest-note">No account needed. Your guest library stays in this browser.</p>}
            <p className="landing-assurance">Don&apos;t just read. Interact with knowledge.</p>
          </div>
        </section>
        <section className="landing-about" aria-labelledby="landing-about-title">
          <div className="landing-about-heading">
            <p className="landing-section-label">MEET PAGESQ</p>
            <h2 id="landing-about-title">What is PagesQ?</h2>
          </div>
          <div className="landing-about-body">
            <p>PagesQ is an AI-powered knowledge companion that lets you have intelligent conversations with your books and documents. Bring a book, course document, or research paper in PDF form, then ask questions grounded in its content.</p>
            <p>Get answers, explore ideas, and understand difficult topics. Each cited answer lets you check the supporting passage and original PDF page.</p>
          </div>
        </section>
        <section className="landing-features" aria-labelledby="landing-features-title">
          <div className="landing-features-intro">
            <p className="landing-section-label">THE PAGESQ PROMISE</p>
            <h2 id="landing-features-title">Don&apos;t just read. Interact with it.</h2>
          </div>
          <div className="landing-feature-list">
            <div><span>01</span><h3>Chat with your books and documents</h3><p>Ask questions about a selected PDF, as naturally as you would ask a reader.</p></div>
            <div><span>02</span><h3>Get answers based on their content</h3><p>Find answers grounded in the PDF and check the cited passage and page.</p></div>
            <div><span>03</span><h3>Summarize chapters and concepts</h3><p>Ask for a summary of a chapter or an important concept covered in the PDF.</p></div>
            <div><span>04</span><h3>Explore difficult ideas</h3><p>Ask follow-up questions to understand topics that need more explanation.</p></div>
            <div><span>05</span><h3>Discover knowledge faster</h3><p>Find what matters without searching through endless pages yourself.</p></div>
          </div>
        </section>
      </main>

      <footer className="landing-footer"><span>PagesQ</span><span>Read closely. Ask freely. Verify the source.</span></footer>
    </div>
  );
}
