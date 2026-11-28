export const defaultSettings = {
  id: 1, installationId: "", installedAt: null as Date | null, brand: "Circuit", brandAr: "سيركت", domain: "", defaultLocale: "en", currency: "AED", logoId: null as string | null,
  forest: "#263B32", coral: "#D66A43", olive: "#C2C75B", ivory: "#F8F5ED", parchment: "#E9E2D2", graphite: "#292B28",
  email: "", phone: "", whatsapp: "", paymentInstructions: "", paymentInstructionsAr: "", terms: "", termsAr: "", privacy: "", privacyAr: "",
  sponsoredFee: 7900, bannerFee: 14900, offerFee: 0, bannerSlots: 4,
  storeApproval: true, phoneVerification: "off", dailyStoreLimit: 50, storeMediaQuotaMb: 100,
};
export type Brand = typeof defaultSettings;
