// Single byte ranges (RFC 9110 section 14): what parseRange makes of a Range header against a body length.
import { describe, expect, it } from "vitest";
import { parseRange } from "../src/lib/http-range";

const part = (start: number, end: number) => ({ kind: "partial", start, end });

describe("parseRange", () => {
  it("serves the whole body when there is no header", () => {
    expect(parseRange(null, 100)).toEqual({ kind: "full" });
    expect(parseRange(undefined, 100)).toEqual({ kind: "full" });
    expect(parseRange("", 100)).toEqual({ kind: "full" });
  });

  it("reads first-last, first- and a suffix", () => {
    expect(parseRange("bytes=0-1", 100)).toEqual(part(0, 1));
    expect(parseRange("bytes=10-", 100)).toEqual(part(10, 99));
    expect(parseRange("bytes=-5", 100)).toEqual(part(95, 99));
    expect(parseRange("bytes=99-99", 100)).toEqual(part(99, 99));
  });

  it("clamps an end past the body and a suffix longer than it", () => {
    expect(parseRange("bytes=90-500", 100)).toEqual(part(90, 99));
    expect(parseRange("bytes=0-99999999999999999999", 100)).toEqual(part(0, 99));
    expect(parseRange("bytes=-500", 100)).toEqual(part(0, 99));
  });

  it("is unsatisfiable when the start is at or past the end, or the suffix is zero", () => {
    expect(parseRange("bytes=100-", 100)).toEqual({ kind: "unsatisfiable" });
    expect(parseRange("bytes=150-200", 100)).toEqual({ kind: "unsatisfiable" });
    expect(parseRange("bytes=-0", 100)).toEqual({ kind: "unsatisfiable" });
  });

  it("ignores malformed headers, other units, several ranges and last < first", () => {
    const ignored = ["bytes=abc", "bytes=-", "bytes=1-2-3", "bytes 0-1", "bytes=0x1-2", "items=0-1", "bytes=0-1,5-6", "bytes=0-1, -5", "bytes=5-2"];
    for (const h of ignored) expect(parseRange(h, 100), h).toEqual({ kind: "full" });
  });

  it("takes the unit in any case and spaces around the numbers", () => {
    expect(parseRange("Bytes=0-1", 100)).toEqual(part(0, 1));
    expect(parseRange(" bytes = 2 - 3 ", 100)).toEqual(part(2, 3));
  });

  it("serves an empty body in full whatever the header", () => {
    expect(parseRange("bytes=0-", 0)).toEqual({ kind: "full" });
    expect(parseRange("bytes=-5", 0)).toEqual({ kind: "full" });
  });
});
