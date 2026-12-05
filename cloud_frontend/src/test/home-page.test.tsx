import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

let signedIn = false;

vi.mock("@/lib/auth/AuthProvider", () => ({
  useAuth: () => ({
    session: signedIn ? { user: { id: "user-1" } } : null,
    loading: false,
  }),
}));

import HomePage from "@/app/page";

describe("HomePage account action", () => {
  it("sends visitors to account creation", () => {
    signedIn = false;
    render(<HomePage />);
    expect(screen.getByRole("link", { name: /create an account/i })).toHaveAttribute("href", "/signup");
    expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Start using PagesQ" })).toContainElement(screen.getByRole("link", { name: /create an account/i }));
  });

  it("sends signed-in readers to their library", () => {
    signedIn = true;
    render(<HomePage />);
    expect(screen.getByRole("link", { name: /open my library/i })).toHaveAttribute("href", "/library");
    expect(screen.getByRole("region", { name: "Start using PagesQ" })).toContainElement(screen.getByRole("link", { name: /open my library/i }));
    expect(screen.queryByRole("link", { name: /create an account/i })).not.toBeInTheDocument();
  });

  it("explains the product and cites its PDF focus", () => {
    signedIn = false;
    render(<HomePage />);
    expect(screen.getByRole("heading", { name: /every book has a conversation waiting/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /what is PagesQ/i })).toBeInTheDocument();
    expect(screen.getByText(/conversational intelligence/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /summarize chapters and concepts/i })).toBeInTheDocument();
    expect(screen.getByText(/supporting passage and original PDF page/i)).toBeInTheDocument();
  });
});
