"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/AuthProvider";
import { AskIcon } from "@/components/AskIcon";
import { loadHistory } from "@/lib/chat/history";

function latestEvidencePath(userId: string, documentId: string): string | null {
  const turn = loadHistory(userId, documentId).findLast((item) => item.status === "ok" && item.answer);
  return turn ? `/chat/${documentId}/evidence/${turn.id}` : null;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { session, loading, signOut } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [lastChatId, setLastChatId] = useState<string | null>(null);
  const [lastEvidencePath, setLastEvidencePath] = useState<string | null>(null);
  const userId = session?.user.id;

  useEffect(() => {
    if (!userId) {
      setLastChatId(null);
      setLastEvidencePath(null);
      return;
    }
    const key = `bookrag-last-chat:${userId}`;
    const chatId = /^\/chat\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i.exec(pathname)?.[1];
    if (chatId) {
      sessionStorage.setItem(key, chatId);
      setLastChatId(chatId);
      setLastEvidencePath(pathname.includes("/evidence/") ? pathname : latestEvidencePath(userId, chatId));
    } else {
      const saved = sessionStorage.getItem(key);
      const valid = saved && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(saved) ? saved : null;
      setLastChatId(valid);
      setLastEvidencePath(valid ? latestEvidencePath(userId, valid) : null);
    }
  }, [pathname, userId]);

  useEffect(() => {
    if (!userId) return;
    function syncAvailableDocuments(event: Event) {
      const { userId: loadedUserId, documentIds } = (event as CustomEvent<{ userId: string; documentIds: string[] }>).detail;
      if (loadedUserId !== userId) return;
      const key = `bookrag-last-chat:${userId}`;
      const saved = sessionStorage.getItem(key);
      if (saved && !documentIds.includes(saved)) {
        sessionStorage.removeItem(key);
        setLastChatId(null);
        setLastEvidencePath(null);
      }
    }
    window.addEventListener("bookrag-documents-loaded", syncAvailableDocuments);
    return () => window.removeEventListener("bookrag-documents-loaded", syncAvailableDocuments);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    function evidenceReady(event: Event) {
      const detail = (event as CustomEvent<{ userId: string; documentId: string; turnId: string }>).detail;
      const activeId = /^\/chat\/([0-9a-f-]{36})(?:\/|$)/i.exec(pathname)?.[1]
        ?? sessionStorage.getItem(`bookrag-last-chat:${userId}`);
      if (detail.userId === userId && detail.documentId === activeId) {
        setLastEvidencePath(`/chat/${detail.documentId}/evidence/${detail.turnId}`);
      }
    }
    window.addEventListener("bookrag-evidence-ready", evidenceReady);
    return () => window.removeEventListener("bookrag-evidence-ready", evidenceReady);
  }, [pathname, userId]);

  useEffect(() => {
    if (!userId) return;
    function selectedDocument(event: Event) {
      const detail = (event as CustomEvent<{ userId: string; documentId: string }>).detail;
      if (detail.userId !== userId || !detail.documentId) return;
      sessionStorage.setItem(`bookrag-last-chat:${userId}`, detail.documentId);
      setLastChatId(detail.documentId);
      setLastEvidencePath(latestEvidencePath(userId!, detail.documentId));
    }
    window.addEventListener("bookrag-selected-document", selectedDocument);
    return () => window.removeEventListener("bookrag-selected-document", selectedDocument);
  }, [userId]);

  useEffect(() => {
    if (!loading && !session) {
      const next = encodeURIComponent(pathname || "/library");
      router.replace(`/login?next=${next}`);
    }
  }, [loading, pathname, router, session]);

  if (loading) {
    return (
      <div className="page">
        <p className="status pulse">Restoring your session…</p>
      </div>
    );
  }
  if (!session) return null;

  async function onLogout() {
    if (session?.user.isAnonymous && !window.confirm(
      "Signing out will remove access to this guest library. Your PDFs will remain private, but you cannot recover them without this browser session. Sign out anyway?",
    )) return;
    await signOut();
    router.replace("/login");
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div>
          <Link className="brand" href="/library" aria-label="PagesQ library">
            Pages<span>Q</span>
          </Link>
          <p className="brand-subtitle">Your books.<br />Deeper answers.</p>
          <nav className="side-nav" aria-label="Main">
            <Link href="/library" aria-current={pathname.startsWith("/library") ? "page" : undefined}>
              <span aria-hidden="true">▤</span> Library
            </Link>
            {pathname.startsWith("/chat/") && !pathname.includes("/evidence/") ? (
              <span className="side-nav-current"><span className="side-nav-icon"><AskIcon /></span> Ask</span>
            ) : (
              <Link href={lastChatId ? `/chat/${lastChatId}` : "/library#books"}><span className="side-nav-icon"><AskIcon /></span> Ask</Link>
            )}
            {lastEvidencePath ? <Link href={lastEvidencePath} aria-current={pathname.includes("/evidence/") ? "page" : undefined}><span aria-hidden="true">▧</span> Evidence</Link>
              : <span className="side-nav-disabled" aria-disabled="true"><span aria-hidden="true">▧</span> Evidence</span>}
          </nav>
        </div>
        <div className="sidebar-account">
          <span className="user-meta" title={session.user.isAnonymous ? "Guest library" : session.user.email}>
            {session.user.isAnonymous ? "Guest library" : session.user.email}
          </span>
          {session.user.isAnonymous && <p className="guest-session-note">This library stays available in this browser. Signing out or clearing site data loses access.</p>}
          <button type="button" className="sidebar-logout" onClick={() => void onLogout()}>
            Log out
          </button>
        </div>
      </aside>
      <div className="shell-content">
        <header className="mobile-topbar">
          <Link className="brand" href="/library">Pages<span>Q</span></Link>
          <nav className="mobile-main-nav" aria-label="Main">
            <Link href="/library" aria-current={pathname.startsWith("/library") ? "page" : undefined}>Library</Link>
            <Link href={lastChatId ? `/chat/${lastChatId}` : "/library#books"} aria-current={pathname.startsWith("/chat/") && !pathname.includes("/evidence/") ? "page" : undefined}>Ask</Link>
            {lastEvidencePath ? <Link href={lastEvidencePath} aria-current={pathname.includes("/evidence/") ? "page" : undefined}>Evidence</Link> : null}
          </nav>
          <button type="button" aria-label="Mobile sign out" onClick={() => void onLogout()}>Log out</button>
        </header>
        {children}
      </div>
    </div>
  );
}
