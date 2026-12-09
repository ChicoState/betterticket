import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ProfilePage } from "./ProfilePage.js";

const profile = {
  name: "Uma User",
  aboutMe: null,
  contactEmail: null,
  contactPhone: null,
  publishEmail: false,
  publishPhone: false,
  avatarUrl: null
};
const session = {
  type: "authenticated" as const,
  user: { id: "user-id", name: "Uma User", username: "uma", role: "USER" as const }
};

describe("ProfilePage", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("loads and saves editable fields with contact publication explicit", async () => {
    const requests: Array<{ path: string; init?: RequestInit }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string, init?: RequestInit) => {
        requests.push({ path, init });
        if (init?.method === "PUT")
          return {
            ok: true,
            json: async () => ({ ...profile, ...JSON.parse(init.body as string) })
          };
        return { ok: true, json: async () => profile };
      })
    );
    const onChanged = vi.fn();
    render(<ProfilePage session={session} onChanged={onChanged} />);
    expect(await screen.findByRole("textbox", { name: "Display name" })).toHaveValue("Uma User");
    expect(
      screen.getByRole("checkbox", { name: "Show my contact email to everyone" })
    ).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Display name" }), {
      target: { value: "Uma Changed" }
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Contact email" }), {
      target: { value: "uma@example.com" }
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Show my contact email to everyone" }));
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
    await waitFor(() =>
      expect(onChanged).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Uma Changed", publishEmail: true })
      )
    );
    expect(requests[1]?.path).toBe("/api/profile");
    expect(JSON.parse(requests[1]?.init?.body as string)).toMatchObject({
      contactEmail: "uma@example.com",
      publishEmail: true
    });
    expect(screen.getByRole("status")).toHaveTextContent("Profile saved.");
  });

  it("asks anonymous visitors to sign in", () => {
    render(<ProfilePage session={{ type: "anonymous" }} onChanged={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/");
  });
});
