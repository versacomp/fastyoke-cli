// Spans cross the boundary as UTF-8 byte offsets (what the crate computes);
// an editor works in UTF-16 code units. `OffsetMap` converts both ways over
// one source, and the two functions are the one-shot forms.

import type { Span } from './types.js';

/** A UTF-16 code-unit range `[from, to)` in a string. */
export interface Range {
  from: number;
  to: number;
}

/**
 * Byte offsets of every UTF-16 index of a source, for converting many spans
 * at once. A byte offset inside a multi-byte character maps to the character's
 * start; the second half of a surrogate pair maps to the end of the pair.
 */
export class OffsetMap {
  private readonly byteAt: Uint32Array;

  constructor(readonly src: string) {
    const n = src.length;
    const byteAt = new Uint32Array(n + 1);
    let bytes = 0;
    for (let i = 0; i < n; i++) {
      byteAt[i] = bytes;
      const unit = src.charCodeAt(i);
      if (unit < 0x80) {
        bytes += 1;
      } else if (unit < 0x800) {
        bytes += 2;
      } else if (unit >= 0xd800 && unit <= 0xdbff && i + 1 < n && isLow(src.charCodeAt(i + 1))) {
        bytes += 4;
        i++;
        byteAt[i] = bytes;
      } else {
        // A BMP character, or a lone surrogate (which reaches Rust as U+FFFD).
        bytes += 3;
      }
    }
    byteAt[n] = bytes;
    this.byteAt = byteAt;
  }

  /** The byte length of the source. */
  get byteLength(): number {
    return this.byteAt[this.src.length] ?? 0;
  }

  /** The byte offset of a UTF-16 index (clamped to the source). */
  byteOffset(index: number): number {
    const i = Math.min(Math.max(index, 0), this.src.length);
    return this.byteAt[i] ?? 0;
  }

  /** The UTF-16 index of a byte offset (clamped; rounds down to a character start). */
  utf16Index(byte: number): number {
    const table = this.byteAt;
    let lo = 0;
    let hi = table.length - 1;
    // The largest index whose byte offset is at most `byte`.
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((table[mid] ?? 0) <= byte) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    return lo;
  }

  /** A byte span as a UTF-16 range. */
  toRange(span: Span): Range {
    const from = this.utf16Index(span.start);
    return { from, to: Math.max(from, this.utf16Index(span.end)) };
  }

  /** A UTF-16 range as a byte span. */
  toSpan(from: number, to: number): Span {
    const start = this.byteOffset(from);
    return { start, end: Math.max(start, this.byteOffset(to)) };
  }
}

function isLow(unit: number): boolean {
  return unit >= 0xdc00 && unit <= 0xdfff;
}

/** A byte span of `src` as a UTF-16 range (one-shot; see `OffsetMap` for many). */
export function spanToRange(src: string, span: Span): Range {
  return new OffsetMap(src).toRange(span);
}

/** A UTF-16 range of `src` as a byte span (one-shot; see `OffsetMap` for many). */
export function rangeToSpan(src: string, from: number, to: number): Span {
  return new OffsetMap(src).toSpan(from, to);
}
