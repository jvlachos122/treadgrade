// Titles and descriptions for /plants/<code>/ only.
// Group hubs and /plants/ keep their own titles.
// Every word in a short name is taken from that plant's NHTSA registrant,
// city, or country. Nothing here looks up a tire brand.
import { decoderPath } from "./dot-reading.js";
import { site } from "./site.js";

/** Same join Base.astro uses: `${title} · ${site.name}`. */
export const PLANT_TITLE_JOIN = " · ";
export const PLANT_TITLE_TOTAL_LIMIT = 70;
/** Soft cap on the part before the site name. The 70-character total is tighter. */
export const PLANT_TITLE_PREFIX_PREFERENCE = 60;
/** Meta description cap from the CTR brief. Tests also allow 160. */
export const PLANT_DESCRIPTION_LIMIT = 155;

export const PLANT_AGE_ACTION = "Enter the last 4 digits to see your tire's week, year and age.";

export const BANNED_PLANT_COPY =
  /\b(best|top-rated|top rated|recommend(?:ed|s|ing)?|better|winner|safest|popular)\b/i;

const LEGAL = new Set([
  "ab",
  "ag",
  "aps",
  "as",
  "bhd",
  "bv",
  "co",
  "company",
  "corp",
  "corporation",
  "cv",
  "doo",
  "gmbh",
  "inc",
  "incorporated",
  "kk",
  "lda",
  "limited",
  "llc",
  "llp",
  "lp",
  "ltd",
  "ltda",
  "nv",
  "oy",
  "plc",
  "pt",
  "pte",
  "pty",
  "pvt",
  "sa",
  "sarl",
  "sas",
  "sdn",
  "snc",
  "spa",
  "srl",
  "ulc",
]);

const FILLER = new Set(["&", "/", "and", "de", "e", "for", "of", "the", "ve", "y"]);

export function plantTitleSuffix() {
  return `${PLANT_TITLE_JOIN}${site.name}`;
}

/** Characters available before " · TreadGrade". */
export function plantTitlePrefixLimit() {
  return Math.min(PLANT_TITLE_PREFIX_PREFERENCE, PLANT_TITLE_TOTAL_LIMIT - plantTitleSuffix().length);
}

export function plantFullTitle(title) {
  return `${title}${plantTitleSuffix()}`;
}

/**
 * The full decoder reads ?tin= and fills the box. Plant codes use that
 * existing parameter. This does not add a URL to the sitemap.
 */
export function plantAgeCheckHref(code) {
  return decoderPath(String(code || "").trim());
}

function clean(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function letters(token) {
  return String(token || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function tokensOf(text) {
  return clean(text)
    .replace(/[.,]+/g, " ")
    .replace(/\//g, " / ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

function isFiller(token) {
  if (FILLER.has(String(token || "").toLowerCase())) return true;
  const key = letters(token);
  if (!key || key.length === 1) return true;
  return LEGAL.has(key);
}

function trimTrailing(words) {
  const next = [...words];
  while (next.length > 1 && isFiller(next[next.length - 1])) next.pop();
  return next;
}

function dropTrailingPlace(words, place) {
  const placeWords = tokensOf(place).map((word) => word.toLowerCase());
  if (!placeWords.length || words.length <= placeWords.length) return words;
  const tail = words.slice(-placeWords.length).map((word) => word.toLowerCase());
  if (tail.every((word, index) => word === placeWords[index])) return words.slice(0, -placeWords.length);
  return words;
}

/**
 * A shorter registrant for the meta description. Parentheticals and a
 * " - site" tail are set aside. Legal suffixes and a trailing city are
 * removed. Remaining words keep the spelling stored on the plant record.
 */
export function registrantShortName(name, city = "") {
  let text = clean(name);
  if (!text) return "";
  const dashed = text.split(/\s[-–—]\s/);
  if (dashed[0].trim()) text = dashed[0].trim();
  text = text.replace(/\([^)]*\)/g, " ");
  let words = tokensOf(text);
  let guard = 0;
  while (guard < 8) {
    guard += 1;
    const before = words.join("\0");
    words = trimTrailing(words);
    words = dropTrailingPlace(words, city);
    words = trimTrailing(words);
    if (words.join("\0") === before) break;
  }
  while (words.length > 1 && (words[0].toLowerCase() === "the" || LEGAL.has(letters(words[0])))) words.shift();
  words = trimTrailing(words);
  return words.join(" ");
}

/**
 * Promises the two checks this page runs. The plant name and city stay in
 * the title. sinceYear comes from the recall file name (POST_YYYY).
 */
export function plantLeafDescription(plant, options = {}) {
  const code = clean(plant?.code).toUpperCase();
  if (!code) throw new Error("Plant description needs a code");
  const year = Number.isInteger(options?.sinceYear) ? options.sinceYear : null;
  const since = year ? ` since ${year}` : "";
  const text = `Check the age of a tire marked with plant code ${code}, and check tire recalls filed${since} by the company registered to that code.`;
  if (text.length > PLANT_DESCRIPTION_LIMIT) {
    throw new Error(`Plant description for ${code} is ${text.length} characters`);
  }
  return text;
}

function within(text) {
  return text.length <= plantTitlePrefixLimit() ? text : "";
}

/**
 * "DOT 05H tire plant: City, Country + age check" when it fits.
 * Otherwise "DOT 05H tire code: Country plant + tire age", then a shorter
 * line that still names the code and says tire. Fields that are blank
 * on the plant record are left out.
 */
export function plantLeafTitle(plant) {
  const code = clean(plant?.code).toUpperCase();
  if (!code) throw new Error("Plant title needs a code");
  const city = clean(plant?.city);
  const country = clean(plant?.country);
  const preferred = city && country ? within(`DOT ${code} tire plant: ${city}, ${country} + age check`) : "";
  if (preferred) return preferred;
  const countryPlant = country ? within(`DOT ${code} tire code: ${country} plant + tire age`) : "";
  if (countryPlant) return countryPlant;
  const countryAge = country ? within(`DOT ${code} tire code: ${country} + tire age`) : "";
  if (countryAge) return countryAge;
  const cityOnly = city ? within(`DOT ${code} tire plant: ${city} + age check`) : "";
  if (cityOnly) return cityOnly;
  const bare = `DOT ${code} tire code + tire age`;
  if (bare.length <= plantTitlePrefixLimit()) return bare;
  throw new Error(`Plant title for ${code} is ${bare.length} characters`);
}
