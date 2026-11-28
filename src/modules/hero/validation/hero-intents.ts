/** Intents the hero module handles, and the slide link rule: internal, locale-relative paths only. */
export const HERO_INTENTS = ["hero.save", "hero.delete"] as const;
export const slideLink = /^\/[\p{L}\d_/?=&%-]*$/u;
