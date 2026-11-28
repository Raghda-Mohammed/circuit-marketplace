/** Intents the orders module handles at the server-action boundary. */
export const PURCHASE_INTENTS = ["purchase.request", "purchase.status"] as const;
export const PURCHASE_STATUSES = ["new", "contacted", "closed"] as const;
