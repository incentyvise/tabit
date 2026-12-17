import { CURATED_CURRENCIES, type CurrencyCode } from "shared";

const CURRENCY_BY_ZONE: Partial<Record<CurrencyCode, string[]>> = {
  USD: [
    "America/New_York", "America/Detroit", "America/Chicago", "America/Denver",
    "America/Boise", "America/Phoenix", "America/Los_Angeles", "America/Anchorage",
    "America/Juneau", "America/Puerto_Rico", "Pacific/Honolulu",
    "America/Indiana/", "America/Kentucky/", "America/North_Dakota/",
  ],
  EUR: [
    "Europe/Amsterdam", "Europe/Andorra", "Europe/Athens", "Europe/Berlin",
    "Europe/Bratislava", "Europe/Brussels", "Europe/Busingen", "Europe/Dublin",
    "Europe/Helsinki", "Europe/Lisbon", "Europe/Ljubljana", "Europe/Luxembourg",
    "Europe/Madrid", "Europe/Malta", "Europe/Monaco", "Europe/Paris",
    "Europe/Riga", "Europe/Rome", "Europe/San_Marino", "Europe/Sofia",
    "Europe/Tallinn", "Europe/Vatican", "Europe/Vienna", "Europe/Vilnius",
    "Europe/Zagreb", "Asia/Nicosia", "Atlantic/Canary", "Atlantic/Madeira",
    "Atlantic/Azores", "Africa/Ceuta",
  ],
  GBP: ["Europe/London", "Europe/Belfast", "Europe/Jersey", "Europe/Guernsey", "Europe/Isle_of_Man"],
  INR: ["Asia/Kolkata", "Asia/Calcutta"],
  CAD: [
    "America/Toronto", "America/Montreal", "America/Vancouver", "America/Edmonton",
    "America/Winnipeg", "America/Halifax", "America/Moncton", "America/Regina",
    "America/St_Johns", "America/Whitehorse", "America/Yellowknife",
  ],
  AUD: ["Australia/"],
  JPY: ["Asia/Tokyo"],
  CHF: ["Europe/Zurich", "Europe/Vaduz"],
  MXN: [
    "America/Mexico_City", "America/Monterrey", "America/Cancun", "America/Merida",
    "America/Tijuana", "America/Hermosillo", "America/Chihuahua", "America/Mazatlan",
    "America/Ciudad_Juarez",
  ],
  BRL: [
    "America/Sao_Paulo", "America/Bahia", "America/Fortaleza", "America/Recife",
    "America/Manaus", "America/Belem", "America/Cuiaba", "America/Campo_Grande",
    "America/Maceio", "America/Porto_Velho", "America/Rio_Branco",
  ],
  CNY: ["Asia/Shanghai", "Asia/Urumqi", "Asia/Chongqing"],
  KRW: ["Asia/Seoul"],
  SGD: ["Asia/Singapore"],
  HKD: ["Asia/Hong_Kong"],
  NOK: ["Europe/Oslo"],
  SEK: ["Europe/Stockholm"],
  DKK: ["Europe/Copenhagen"],
  PLN: ["Europe/Warsaw"],
  THB: ["Asia/Bangkok"],
  IDR: ["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura", "Asia/Pontianak"],
  PHP: ["Asia/Manila"],
  ZAR: ["Africa/Johannesburg"],
  AED: ["Asia/Dubai"],
};

/** The offered currency used in a timezone; USD when unknown or not offered. */
export function currencyForTimezone(timezone: string): CurrencyCode {
  for (const code of CURATED_CURRENCIES) {
    const zones = CURRENCY_BY_ZONE[code] ?? [];
    if (zones.some((z) => (z.endsWith("/") ? timezone.startsWith(z) : z === timezone))) {
      return code;
    }
  }
  return "USD";
}

/**
 * Timezone is a better signal than `navigator.language`: "en-US" is the default
 * on phones all over the world, the clock almost never is.
 */
export function detectLocale(): { timezone: string; currency: CurrencyCode } {
  let timezone = "UTC";
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    // keep UTC
  }
  // Older Chromium reports the legacy name.
  if (timezone === "Asia/Calcutta") timezone = "Asia/Kolkata";
  return { timezone, currency: currencyForTimezone(timezone) };
}
