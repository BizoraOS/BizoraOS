import type { BusinessGoal, BusinessType, TeamSize } from "@stellaros/types";

export const BUSINESS_TYPES: readonly { value: BusinessType; label: string }[] =
  [
    { value: "agency", label: "Agency or studio" },
    { value: "freelancer", label: "Freelancer" },
    { value: "consulting", label: "Consulting or professional services" },
    { value: "software", label: "Software or IT services" },
    { value: "ecommerce", label: "Online store" },
    { value: "retail", label: "Shop or retail" },
    { value: "other", label: "Something else" },
  ];

export const TEAM_SIZES: readonly { value: TeamSize; label: string }[] = [
  { value: "just_me", label: "Just me" },
  { value: "2_5", label: "2–5 people" },
  { value: "6_20", label: "6–20 people" },
  { value: "21_plus", label: "More than 20" },
];

export const GOALS: readonly {
  value: BusinessGoal;
  label: string;
  description: string;
}[] = [
  {
    value: "invoicing",
    label: "Send invoices",
    description: "Create professional invoices and track who has paid.",
  },
  {
    value: "payments",
    label: "Get paid in USDC",
    description: "Let clients abroad pay you in digital dollars, in seconds.",
  },
  {
    value: "inventory",
    label: "Track inventory",
    description: "Keep stock levels and know when to reorder. Coming soon.",
  },
];

/**
 * Countries offered in onboarding: the launch market first (PRD, Target users), then
 * the markets named for later, then where clients usually are. Names come from Intl.
 */
export const COUNTRY_CODES = [
  "NG",
  "GH",
  "KE",
  "ZA",
  "EG",
  "RW",
  "UG",
  "TZ",
  "CI",
  "SN",
  "CM",
  "MA",
  "GB",
  "US",
  "CA",
  "IE",
  "DE",
  "FR",
  "NL",
  "AE",
  "IN",
] as const;

export function countryName(code: string, locale?: string): string {
  try {
    return (
      new Intl.DisplayNames(locale ? [locale] : undefined, {
        type: "region",
      }).of(code) ?? code
    );
  } catch {
    return code;
  }
}

/** The browser's country ("en-NG" -> "NG") if we offer it, else Nigeria. */
export function guessCountry(): string {
  const region = /-([A-Z]{2})$/.exec(navigator.language)?.[1];
  return region !== undefined &&
    (COUNTRY_CODES as readonly string[]).includes(region)
    ? region
    : "NG";
}

/** The browser's IANA time zone, e.g. "Africa/Lagos". */
export function guessTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Lagos";
}
