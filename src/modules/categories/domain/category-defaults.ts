export const categoryDefaults = [
  { slug: "satellite-receivers", name: "Satellite Receivers", nameAr: "أجهزة الاستقبال", icon: "satellite", position: 1 },
  { slug: "speakers-subwoofers", name: "Speakers & Subwoofers", nameAr: "السماعات ومضخّمات الصوت", icon: "audio", position: 2 },
  { slug: "tvs-screens", name: "TVs & Screens", nameAr: "التلفزيونات والشاشات", icon: "tv", position: 3 },
  { slug: "computers-accessories", name: "Computers & Accessories", nameAr: "الحواسيب وملحقاتها", icon: "computer", position: 4 },
  { slug: "spare-parts", name: "Spare Parts", nameAr: "قطع الغيار", icon: "chip", position: 5 },
];
/** Default seller tiers. Prices are MAJOR units and are converted per currency at installation. */

export const icons = ["satellite", "audio", "tv", "computer", "chip"] as const;
