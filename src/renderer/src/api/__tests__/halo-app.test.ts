/**
 * TD-113: only Halo's own failure envelope is a refusal. A 403 from API
 * Gateway, WAF or CloudFront says nothing about the account.
 */

import { describe, expect, it } from "vitest";
import { refusalMessage, SIGN_IN_REFUSED } from "../../../../shared/halo-app";

describe("refusalMessage", () => {
  it("is the message in Halo's fail envelope", () => {
    expect(refusalMessage({ status: "fail", statusCode: 403, message: "Viewers only." })).toBe(
      "Viewers only."
    );
  });

  it("falls back to a fixed sentence when the envelope has no message", () => {
    expect(refusalMessage({ status: "fail", statusCode: 403 })).toBe(SIGN_IN_REFUSED);
    expect(refusalMessage({ status: "fail", message: "" })).toBe(SIGN_IN_REFUSED);
  });

  it("is null for a gateway body with no status", () => {
    expect(refusalMessage({ message: "Forbidden" })).toBeNull();
  });

  it("is null for anything that is not an object", () => {
    expect(refusalMessage(null)).toBeNull();
    expect(refusalMessage(undefined)).toBeNull();
    expect(refusalMessage("Forbidden")).toBeNull();
  });
});
