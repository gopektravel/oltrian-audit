import { describe, expect, it } from "vitest";
import { checkNapConsistency, normaliseAddress, normalisePhone } from "../src/research/nap";

describe("NAP consistency", () => {
  it("treats formatting differences as consistent", () => {
    const r = checkNapConsistency([
      { source: "Google Places", name: "Bakkerij Van Damme", address: "Markt 1, 8000 Brugge", phone: "+32 50 12 34 56" },
      { source: "OpenStreetMap", name: "Bakkerij Van Damme BV", address: "Markt 1, Brugge", phone: "050 123 456" },
    ]);
    expect(r.fields.find((f) => f.field === "phone")!.status).toBe("consistent");
    expect(r.fields.find((f) => f.field === "name")!.status).toBe("consistent");
    expect(r.score).toBe(1);
  });
  it("flags a real phone mismatch between sources", () => {
    const r = checkNapConsistency([
      { source: "Google Places", phone: "+32 50 12 34 56" },
      { source: "website", phone: "+32 9 999 99 99" },
    ]);
    expect(r.fields.find((f) => f.field === "phone")!.status).toBe("inconsistent");
    expect(r.problems.join(" ")).toMatch(/phone differs/);
    expect(r.score).toBe(0);
  });
  it("never counts missing data as a mismatch", () => {
    const r = checkNapConsistency([{ source: "Google Places", phone: "+32 50 12 34 56" }, { source: "website", name: "Van Damme" }]);
    expect(r.fields.find((f) => f.field === "phone")!.status).toBe("single-source");
    expect(r.fields.find((f) => f.field === "address")!.status).toBe("missing");
    expect(r.problems).toEqual([]);
  });
  it("normalises phones to the last nine digits", () => {
    expect(normalisePhone("+32 50 12 34 56")).toBe("050123456");
    expect(normalisePhone("050/12.34.56")).toBe("050123456");
  });
  it("normalises street abbreviations", () => {
    expect(normaliseAddress("Kerkstr. 1, Gent")).toBe("kerkstraat 1 gent");
  });
});
