import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MotionSelect } from "@/components/MotionSelect";

describe("MotionSelect", () => {
  it("opens, changes a language, and supports keyboard navigation", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MotionSelect id="language" label="Question language" value="en" onChange={onChange}
      options={[{ value: "en", label: "English" }, { value: "ml", label: "Malayalam" }]} />);

    const trigger = screen.getByRole("button", { name: "Question language" });
    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    await user.click(screen.getByRole("option", { name: "Malayalam" }));
    expect(onChange).toHaveBeenCalledWith("ml");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    await user.keyboard("{ArrowDown}");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{Escape}");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });
});
