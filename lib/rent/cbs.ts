import type { Subject } from "@/types/property";

/**
 * CBS area-average rent — the rent data source. Israel has no per-property rent
 * registry (unlike Tax-Authority sale deals), so rent comes from the Central
 * Bureau of Statistics' published averages: nationally by dwelling size, and by
 * city for a 3.5–4 room dwelling. Official, dated figures, shown with their source
 * so the rent number stays fully traceable. Deterministic — like lib/stats, no
 * LLM and no I/O.
 *
 * Source: CBS price monthly 10/2026, table 4.9 (free-market rent), Q3 2026, as
 * reproduced at klikatnadlan.co.il/rentq32026.
 * (Static dated snapshot: rent averages move quarterly; refresh on CBS release.)
 */
export const CBS_RENT = {
  period: "רבעון 3, 2026",
  sourceLabel: 'הלמ"ס — מחירים ממוצעים של שכר דירה, לוח 4.9',
  sourceUrl:
    "https://www.cbs.gov.il/he/subjects/Pages/מחירים-ממוצעים-של-שכר-דירה.aspx",
  readFrom: "https://klikatnadlan.co.il/rentq32026/",
} as const;

// National average monthly rent (₪) by dwelling-size group.
export const RENT_BY_SIZE = [
  { group: "1–2", rent: 3789 },
  { group: "2.5–3", rent: 4492 },
  { group: "3.5–4", rent: 5497 },
  { group: "4.5+", rent: 7195 },
] as const;
export const CITY_SIZE = RENT_BY_SIZE[2]; // the size group the by-city figures cover

// Average monthly rent (₪) for a 3.5–4 room dwelling, by city.
export const CITY_RENT: Record<string, number> = {
  "תל אביב-יפו": 8919,
  הרצליה: 7127,
  "רמת גן": 6864,
  ירושלים: 6257,
  "כפר סבא": 6092,
  "ראשון לציון": 5615,
  חולון: 5488,
  "פתח תקווה": 5402,
  נתניה: 5334,
  "בת ים": 5279,
  "בית שמש": 5164,
  רחובות: 5144,
  "בני ברק": 5087,
  אשדוד: 4900,
  חדרה: 4462,
  חיפה: 4099,
  אשקלון: 4042,
  "באר שבע": 3520,
};

export type RentEstimate = {
  monthly: number; // estimated monthly rent ₪
  basis: "city" | "national"; // whether a city match refined the figure
  city: string | null; // matched CBS city (null → national fallback)
  cityRent: number | null; // the city's CBS average for `citySizeGroup`, if matched
  citySizeGroup: string;
  sizeGroup: string; // matched dwelling-size group
};

function sizeIndex(rooms: number | undefined): number {
  if (rooms == null) return 1; // default to the 2.5–3 group
  if (rooms < 2.5) return 0;
  if (rooms < 3.5) return 1;
  if (rooms < 4.5) return 2;
  return 3;
}

/**
 * Estimate monthly rent from CBS averages: a city's 3.5–4 room average scaled to the
 * subject's size by the national size ratio, or the national size average when
 * the city isn't in CBS's city list.
 */
export function estimateRent(subject: Subject): RentEstimate {
  const size = RENT_BY_SIZE[sizeIndex(subject.rooms)];
  const cityKey = subject.address.city?.trim();
  const cityRent = cityKey ? CITY_RENT[cityKey] : undefined;
  if (cityRent != null) {
    return {
      monthly: Math.round((cityRent * size.rent) / CITY_SIZE.rent),
      basis: "city",
      city: cityKey!,
      cityRent,
      citySizeGroup: CITY_SIZE.group,
      sizeGroup: size.group,
    };
  }
  return {
    monthly: size.rent,
    basis: "national",
    city: null,
    cityRent: null,
    citySizeGroup: CITY_SIZE.group,
    sizeGroup: size.group,
  };
}
