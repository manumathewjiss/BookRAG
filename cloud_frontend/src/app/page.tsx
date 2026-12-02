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
            <p className="landing-kicker">Conversational intelligence for your PDFs</p>
            <h1 id="landing-title">Every book has a<br /><em>conversation waiting.</em></h1>
            <p className="landing-intro">
              Ask questions about your course material, books, and research PDFs.
              Understand difficult ideas and check the original page behind each cited answer.
            </p>
            <div className="landing-actions">
              {!loading && session && <Link className="landing-primary" href={destination}>{actionLabel} <span aria-hidden="true">→</span></Link>}
              {!loading && !session && guestAvailable && <GuestAccessButton className="landing-primary" />}
              {!loading && !session && <Link className={guestAvailable ? "landing-secondary" : "landing-primary"} href={destination}>{actionLabel}{!guestAvailable && <span aria-hidden="true">→</span>}</Link>}
            </div>
            {!loading && !session && guestAvailable && <p className="landing-guest-note">No account needed. Your guest library stays in this browser.</p>}
            <p className="landing-assurance">Don’t just read. Interact with what’s on the page.</p>
          </div>
        </section>
        <section className="landing-about" aria-labelledby="landing-about-title">
          <div className="landing-about-heading">
            <p className="landing-section-label">MEET PAGESQ</p>
            <h2 id="landing-about-title">A conversation with your reading.</h2>
          </div>
          <div className="landing-about-body">
            <p>PagesQ is a reading companion for PDFs. Choose a book or course document, ask a question, and get an answer grounded in its pages. Open the cited passage and PDF page to see where the answer came from.</p>
            <p>It helps students work through course material and gives readers a faster way to explore a document without losing sight of the source.</p>
          </div>
        </section>
        <section className="landing-features" aria-labelledby="landing-features-title">
          <div className="landing-features-intro">
            <p className="landing-section-label">WHAT YOU CAN DO</p>
            <h2 id="landing-features-title">Read with more clarity.</h2>
          </div>
          <div className="landing-feature-list">
            <div><span>01</span><h3>Ask your PDF</h3><p>Get answers to questions about the document you selected.</p></div>
            <div><span>02</span><h3>Explore difficult ideas</h3><p>Ask for an explanation or summary of a topic covered in its pages.</p></div>
            <div><span>03</span><h3>Check the evidence</h3><p>Read cited passages and open the original PDF page beside an answer.</p></div>
            <div><span>04</span><h3>Use your language</h3><p>Ask questions and receive answers in a language you choose.</p></div>
          </div>
        </section>
      </main>

      <footer className="landing-footer"><span>PagesQ</span><span>Read closely. Ask freely. Verify the source.</span></footer>
    </div>
  );
}
