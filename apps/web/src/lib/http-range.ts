// Single byte ranges (RFC 9110 section 14) for binary bodies held in memory, such as the read-aloud MP3.
// iOS Safari plays media only from a server that honours Range; it probes with bytes=0-1 first.

/** How to answer: the whole body (200), one slice with an inclusive end (206), or 416. */
export type ByteRange = { kind: "full" } | { kind: "partial"; start: number; end: number } | { kind: "unsatisfiable" };

const FULL: ByteRange = { kind: "full" };
const UNSATISFIABLE: ByteRange = { kind: "unsatisfiable" };
const SINGLE = /^bytes\s*=\s*(\d*)\s*-\s*(\d*)$/i;

/**
 * One `Range` header read against a body of `total` bytes. Missing, malformed, another unit, several ranges or
 * last < first: "full" (a server may always ignore Range). A start at or past the end, or a zero suffix: "unsatisfiable".
 */
export function parseRange(header: string | null | undefined, total: number): ByteRange {
  const m = header ? SINGLE.exec(header.trim()) : null;
  if (!m || total <= 0) return FULL;
  const [, first = "", last = ""] = m;
  if (first === "") {
    if (last === "") return FULL;
    const n = Number(last);
    return n === 0 ? UNSATISFIABLE : { kind: "partial", start: Math.max(0, total - n), end: total - 1 };
  }
  const start = Number(first);
  if (last !== "" && Number(last) < start) return FULL;
  if (start >= total) return UNSATISFIABLE;
  return { kind: "partial", start, end: last === "" ? total - 1 : Math.min(Number(last), total - 1) };
}

/**
 * `bytes` answered for `req`: 200 in full, 206 with the slice and its content-range, or 416 naming only the total.
 * `headers` go on every answer; all say accept-ranges: bytes. The 416 has no body, so no content-type, and is not cached.
 */
export function rangedResponse(req: Request, bytes: Uint8Array, headers: Record<string, string>): Response {
  const total = bytes.byteLength;
  // No ETag or Last-Modified is sent, so an If-Range can never match: answer with the whole body.
  const range = req.headers.has("if-range") ? FULL : parseRange(req.headers.get("range"), total);
  const out = new Headers(headers);
  out.set("accept-ranges", "bytes");
  if (range.kind === "unsatisfiable") {
    out.delete("content-type");
    out.set("cache-control", "no-store");
    out.set("content-range", `bytes */${total}`);
    return new Response(null, { status: 416, headers: out });
  }
  const [start, end] = range.kind === "partial" ? [range.start, range.end] : [0, total - 1];
  const body = bytes.subarray(start, end + 1);
  out.set("content-length", String(body.byteLength));
  if (range.kind === "partial") out.set("content-range", `bytes ${start}-${end}/${total}`);
  return new Response(new Blob([body as BlobPart]), { status: range.kind === "partial" ? 206 : 200, headers: out });
}
