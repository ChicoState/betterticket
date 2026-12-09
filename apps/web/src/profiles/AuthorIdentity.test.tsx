import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { AuthorIdentity } from "./AuthorIdentity.js";

describe("AuthorIdentity", () => {
  afterEach(() => cleanup());

  it("shows published contact details on focus and has no card for anonymous authors", () => {
    render(
      <AuthorIdentity
        name="Uma User"
        profile={{
          name: "Uma User",
          aboutMe: "Campus support",
          contactEmail: "uma@example.com",
          contactPhone: null,
          avatarUrl: "/api/avatars/test"
        }}
      />
    );
    const trigger = screen.getByRole("button", { name: "Uma User" });
    fireEvent.focus(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Campus support")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "uma@example.com" })).toHaveAttribute(
      "href",
      "mailto:uma@example.com"
    );
    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("does not reveal a profile for anonymous posts", () => {
    render(<AuthorIdentity name={null} profile={null} />);
    expect(screen.getByText("Anonymous")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
