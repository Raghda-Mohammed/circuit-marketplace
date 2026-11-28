import { z } from "zod";
import type { businesses } from "@/db/schema";

export type StoreRow = typeof businesses.$inferSelect;
export const validId = (value: string) => z.uuid().safeParse(value).success;
export const searchTerm = (value: string) =>
  `%${value.slice(0, 90).replace(/[\\%_]/g, "\\$&")}%`;
