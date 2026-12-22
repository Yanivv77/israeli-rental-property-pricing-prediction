# Data sources, limits & caveats

Verified **2026-12-22**.

## Which services need a key

| Service | Key? | Env var |
|---|---|---|
| Neon (Postgres, the fridge) | yes | `DATABASE_URL` |
| Gemini (AI narrative) | yes | `GEMINI_API_KEY` (`GEMINI_MODEL` optional) |
| over.org.il (addresses + deals) | no | `OVER_BASE_URL` optional |

## Deals and addresses: over.org.il

[גרסאות לעם](https://www.over.org.il/projects/deals) publishes an open copy of the
Israel Tax Authority's sales register (about 3.8 million sales since 1998) and an
address → gush/helka index, both behind a public REST API
([docs](https://www.over.org.il/api), [OpenAPI](https://www.over.org.il/openapi.json)).
It states that use is open to everyone for any purpose, commercial included, and
asks integrators to keep a local cache.

| Call | Used for |
|---|---|
| `GET /api/settlements/resolve?q=` | city text → official settlement code and name |
| `GET /api/nadlan/lookup?city=&street=&number=&fields=identity,addresses` | address → gush/helka |
| `GET /api/nadlan/streets?q=` | which cities have a street, when no city was given |
| `GET /api/deals/search?gush=&date_from=&limit=200&offset=` | sales in a block |

**Limits.** 30–120 calls a minute per endpoint and IP; past that, `429` with
`Retry-After`. A busy archive answers `503`. `lib/over/http.ts` spaces calls 350 ms
apart and retries only `429`, `5xx` and network errors.

### What the data needs before it can be averaged

- **A row is a tax declaration, not a sale.** `amount` covers only `portion` of the
  home while `area_sqm` is all of it, so a third of a flat looks like a flat at a
  third of the price. A sale above the capital-gains exemption ceiling (₪5,008,000)
  arrives as two rows: exactly the ceiling, plus the remainder. `wholeSales` in
  `lib/deals/provider.ts` puts both back together.
- **"מגורים" is not homes.** 99% of those rows have no room count and most are land or
  rights. Dwellings are an explicit list of types.
- **A parcel's city is not always the address's city.** עמישב 40 is in Tel Aviv, but its
  block is registered under Givatayim, so the two codes differ and the address is right.
  The address can be wrong when the codes differ and `point_source` is `govmap_address`:
  "יפו 26" in Jerusalem returns a parcel in Rahat. The geocoder keeps such an address only
  within 300 m of another house on the street. On 18 streets checked, the real ones were
  within 80 m and the misplaced ones over 1 km away.
- **A border street is split between cities.** עמישב 39 is listed in Givatayim and 40, across
  the road, only in Tel Aviv. When a house is missing from the typed city, the geocoder
  searches 300 m around the nearest number on that street (`lat`, `lon`, `radius_m`), and
  keeps the typed city as the label. That can change the rent average, not the value.
  The radius is measured from the parcel, so it also finds דרך השלום 147, whose own point is
  1.7 km off but whose parcel is the one 145 stands on.
- **Not published:** floor and exact address. Addresses come from a crosswalk and some
  parcels have none.

### The data stops at mid-September 2026

The Tax Authority put its site behind an ID login on 30 September 2026, so the open
copy [cannot currently be refreshed](https://www.z-g.co.il/haplilist/real-estate-deals-open).
The report shows the date of the latest sale in the block. The valuation uses a
two-year window, so the sample shrinks as time passes unless the source resumes or
is replaced. `DealsProvider` is the seam to replace it at.

## Rent: CBS

`lib/rent/cbs.ts` holds a dated snapshot of CBS table 4.9 (Q3 2026): national average
by dwelling size, and 3.5–4 room average for the 18 largest cities. The figures were
taken from a [published reproduction of the table](https://klikatnadlan.co.il/rentq32026/),
because the CBS file itself could not be located. Refresh it each quarter.

## Why not govmap

The app used govmap's undocumented `/api/real-estate/*` and autocomplete endpoints until
December 2026. govmap now rejects every non-browser client with `403 Request blocked`,
and the deals endpoints
[require a reCAPTCHA token](https://github.com/Benornm/nadlan-mcp). That is a deliberate
access control, so the app doesn't try to get around it. The
[official govmap API](https://api.govmap.gov.il/) is browser JavaScript tied to an
approved domain and token. It offers search and map layers, not a server-side deals feed.
