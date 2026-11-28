import { z } from "zod";

/** Boundary schema for the favorite-toggle endpoint. */
export const favoriteInput = z.object({
  id: z.uuid(),
  saved: z.boolean(),
});
