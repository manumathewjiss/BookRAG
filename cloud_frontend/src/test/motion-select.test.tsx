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

  it("filters a long language list and selects the searched result", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const options = ["English", "Hindi", "Sanskrit", "Spanish", "Tamil", "Telugu", "Malayalam",
      "Bengali", "French", "Italian", "Gujarati", "Kannada", "Japanese"]
      .map((label) => ({ value: label.toLowerCase(), label }));
    render(<MotionSelect id="language" label="Question language" value="english" onChange={onChange} options={options} />);

    await user.click(screen.getByRole("button", { name: "Question language" }));
    await user.type(screen.getByRole("searchbox", { name: "Search question language" }), "jap");
    expect(screen.getByRole("option", { name: "Japanese" })).toBeVisible();
    expect(screen.queryByRole("option", { name: "Malayalam" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: "Japanese" }));
    expect(onChange).toHaveBeenCalledWith("japanese");
  });
});
