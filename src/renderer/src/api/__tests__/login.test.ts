/**
 * TD-113: Halo's HALO-310 gate keys on `app` in the login body, so a login
 * that leaves it out is let through as any account.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import client from "../client";
import { login } from "../halo";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("login", () => {
  it("says it is Thunder", async () => {
    const post = vi.spyOn(client, "post").mockResolvedValue({ data: { data: {} } });

    await login("kyle@example.com", "hunter2");

    expect(post).toHaveBeenCalledWith("v1/login", {
      email: "kyle@example.com",
      password: "hunter2",
      app: "thunder",
    });
  });
});
