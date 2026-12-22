/**
 * Splits a free-text Israeli address into house number + candidate street/city
 * pairs. Pure. Where the city starts is unknowable from the text alone
 * ("הרצל ראשון לציון"), so candidates come back most-likely first and the
 * geocoder keeps the first one whose city is a real settlement.
 */
export type ParsedAddress = {
  text: string; // cleaned, without the house number
  house: number | null;
  suffix: string | null; // the "א" of "12א"
  splits: { street: string; city: string }[];
};

const CITY_ALIASES: Record<string, string> = {
  'ת"א': "תל אביב",
  'פ"ת': "פתח תקווה",
  'ב"ש': "באר שבע",
  'ראשל"צ': "ראשון לציון",
  "י-ם": "ירושלים",
};

// JS \b ignores Hebrew letters, so token edges are spelled out.
const START = String.raw`(?<=^|[\s,])`;
const END = String.raw`(?=$|[\s,])`;
const UNIT = new RegExp(`${START}(?:דירה|קומה|כניסה)\\s*(?:\\d{1,3}|[א-ת])${END}`, "g");
const ZIP = new RegExp(`${START}\\d{5,7}${END}`, "g");
const COUNTRY = new RegExp(`${START}ישראל\\s*$`);
const HOUSE = new RegExp(`${START}(\\d{1,4})(?:[/-]\\d{1,4})?(?:\\s?([א-ת]))?${END}`, "g");

const tidy = (s: string) =>
  s.replace(/\s+/g, " ").replace(/\s*,[\s,]*/g, ", ").replace(/^[\s,]+|[\s,]+$/g, "");

const LONGEST_CITY_WORDS = 3;

// Longest city first: "באר יעקב" must win over "יעקב".
function splitWords(text: string, cityAt: "start" | "end") {
  const w = text.split(/[\s,]+/).filter(Boolean);
  const out: { street: string; city: string }[] = [];
  for (let n = Math.min(LONGEST_CITY_WORDS, w.length - 1); n > 0; n--) {
    const cut = cityAt === "end" ? w.length - n : n;
    const [head, tail] = [w.slice(0, cut).join(" "), w.slice(cut).join(" ")];
    out.push(cityAt === "end" ? { street: head, city: tail } : { street: tail, city: head });
  }
  // A leading "שדרות" is a boulevard, not the town: "שדרות רוטשילד 10".
  return out.filter((s) => cityAt === "end" || s.city !== "שדרות");
}

function splitText(text: string, cityFirst: boolean) {
  const parts = text.split(", ").filter(Boolean);
  if (parts.length > 1) {
    const [first, last] = [parts[0], parts[parts.length - 1]];
    const streetFirst = { street: first, city: last };
    const cityLeads = { street: last, city: first };
    return cityFirst ? [cityLeads, streetFirst] : [streetFirst, cityLeads];
  }
  const [a, b] = cityFirst ? (["start", "end"] as const) : (["end", "start"] as const);
  return [...splitWords(text, a), ...splitWords(text, b)];
}

export function parseAddress(raw: string): ParsedAddress {
  const clean = tidy(
    raw
      .replace(/[׳’`]/g, "'")
      .replace(/[״”“]/g, '"')
      .replace(UNIT, " ")
      .replace(ZIP, " ")
      .replace(COUNTRY, " "),
  );

  const m = [...clean.matchAll(HOUSE)].at(-1);
  const before = tidy(m ? clean.slice(0, m.index) : clean);
  const after = tidy(m ? clean.slice(m.index + m[0].length) : "");

  let splits: ParsedAddress["splits"];
  if (before && after) {
    const lastPart = after.split(", ").at(-1)!;
    splits = [
      { street: before, city: lastPart },
      // "דיזנגוף 50 הצפון הישן תל אביב": the city is only the tail.
      ...splitWords(lastPart, "end").map(({ city }) => ({ street: before, city })),
    ];
  } else {
    splits = splitText(before || after, !!m && !after);
  }

  return {
    text: tidy(`${before} ${after}`),
    house: m ? Number(m[1]) : null,
    suffix: m?.[2] ?? null,
    splits: splits.map((s) => ({ ...s, city: CITY_ALIASES[s.city] ?? s.city })),
  };
}
