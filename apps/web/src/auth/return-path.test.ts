import { describe, expect, it } from "vitest";

import { safeReturnPath, signInHref } from "./return-path.js";

describe("signInHref", () => {
  it("links to the gateway with the page to return to", () => {
    expect(signInHref("/tickets/abc?x=1")).toBe("/?next=%2Ftickets%2Fabc%3Fx%3D1");
  });
});

describe("safeReturnPath", () => {
  it.each(["/new", "/tickets/abc", "/tickets?sort=newest"])("accepts %s", (path) => {
    expect(safeReturnPath(path)).toBe(path);
  });

  it.each([
    ["a missing value", null],
    ["an empty value", ""],
    ["a protocol-relative URL", "//evil.example"],
    ["a backslash URL", "/\\evil.example"],
    ["a URL hidden by a tab", "/\t/evil.example"],
    ["a URL hidden by a newline", "/\n/evil.example"],
    ["an absolute URL", "https://evil.example"],
    ["a script URL", "javascript:alert(1)"],
    ["a relative path", "tickets"],
    ["the gateway itself", "/"]
  ])("falls back to the ticket list for %s", (_name, value) => {
    expect(safeReturnPath(value)).toBe("/tickets");
  });
});
