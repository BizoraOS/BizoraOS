import { Timestamp } from "firebase-admin/firestore";

/**
 * Firestore Timestamps -> Date, deeply, so documents can be parsed with the
 * @stellaros/types schemas (which use z.date()). Writes need no conversion: the Admin
 * SDK stores a Date as a Timestamp.
 */
export function timestampsToDates(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toDate();
  return mapContainer(value, timestampsToDates);
}

/** Date -> ISO 8601 string, deeply, for API responses (apiResource). */
export function datesToIsoStrings(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  return mapContainer(value, datesToIsoStrings);
}

function mapContainer(
  value: unknown,
  map: (item: unknown) => unknown,
): unknown {
  if (Array.isArray(value)) return value.map(map);
  if (
    typeof value === "object" &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, map(item)]),
    );
  }
  return value;
}
