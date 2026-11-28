import { describe, expect, it } from "vitest";
import { productCodeFromId } from "@/modules/products/domain/product-code";

describe("productCodeFromId", () => {
  it("generates a stable 64-bit public code from a UUID", () => {
    expect(productCodeFromId("12345678-1234-4abc-8def-1234567890ab")).toBe("P-1234567812344ABC");
  });

  it("rejects malformed identifiers", () => {
    expect(() => productCodeFromId("not-a-uuid")).toThrow("A valid UUID is required");
  });
});
