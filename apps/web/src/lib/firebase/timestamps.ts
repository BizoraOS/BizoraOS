import { Timestamp } from "firebase/firestore";

/**
 * Firestore Timestamps -> Date, deeply, so documents read in the browser can be parsed
 * with the @stellaros/types schemas (which use z.date()). The web twin of
 * services/api/src/common/firestore/timestamps.ts.
 */
export function timestampsToDates(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toDate();
  if (Array.isArray(value)) return value.map(timestampsToDates);
  if (
    typeof value === "object" &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        timestampsToDates(item),
      ]),
    );
  }
  return value;
}
