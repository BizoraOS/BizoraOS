import { z } from "zod";
import { zodDto } from "./zod-dto.js";

/** Route params `{ id }` for a Firestore document id (URL-safe, never "/" or "."). */
export class IdParamsDto extends zodDto(
  z.strictObject({
    id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/, "Invalid id"),
  }),
) {}
