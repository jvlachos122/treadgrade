import { cleanSpace, formatNumber, formatUtcDate, formatVerified, wearRange } from "./format.js";
import { USUAL_TEMPERATURE, USUAL_TRACTION } from "./grade-quality.js";
import { brandKey, nameKey } from "./normalize.js";
import { SIZE_VARIANCE_PATH } from "./size-variance.js";

/**
 * Tire lines whose NHTSA line name contains the exact characters "(OE)".
 * The section is an anchor on the existing treadwear-by-size guide.
 * It does not add a route.
 *
 * A line is one brand string and one line name after letter case and
 * spacing are normalized. Brand punctuation is ignored, which is the same
 * brand identity the catalog uses. The line name keeps its punctuation, so
 * a space or a hyphen stays part of the name. The match is case-sensitive:
 * "(oe)" and a bare OE are not listed.
 *
 * Size rows are the catalog rows kept after exact duplicate grade rows are
 * dropped. Grades are the letters and whole numbers on those rows.
 * Nothing here decides that a tire was installed on a vehicle.
 *
 * The definition is 49 U.S.C. § 30102(b)(1)(C) as published in the
 * United States Code, 2023 edition, by the U.S. Government Publishing
 * Office, retrieved on OE_STATUTE_RETRIEVED. That paragraph applies in
 * the sections the statute names.
 */

export const OE_MARK = "(OE)";
export const OE_LINE_NAMES_ID = "oe-line-names";
export const OE_LINE_NAMES_HEADING = "Line names that contain (OE)";
export const OE_LINE_NAMES_HREF = `${SIZE_VARIANCE_PATH}#${OE_LINE_NAMES_ID}`;

export const OE_STATUTE_URL =
  "https://www.govinfo.gov/content/pkg/USCODE-2023-title49/html/USCODE-2023-title49-subtitleVI-partA-chap301-subchapI-sec30102.htm";
export const OE_STATUTE_RETRIEVED = "2026-12-03";
export const OE_STATUTE_EDITION = "2023";

export const OE_DEFINITION_SENTENCE =
  "OE means original equipment: motor vehicle equipment, including a tire, installed on a motor vehicle at the time of delivery to the first purchaser.";

/** Clause (b)(1)(C), without the section cross-reference. */
export const OE_DEFINITION_QUOTE =
  "“original equipment” means motor vehicle equipment (including a tire) installed in or on a motor vehicle at the time of delivery to the first purchaser.";

export const OE_STATUTE_LEAD =
  "49 U.S.C. § 30102(b)(1)(C) states that definition for sections 30117(b), 30118–30121, and 30166(f).";

export const BANNED_OE_WORD = /\b(best|recommend(?:ed|s|ing)?)\b/i;

const cache = { ratings: null, catalog: null, report: null };

function noun(count, singular, plural = `${singular}s`) {
  return `${formatNumber(count)} ${count === 1 ? singular : plural}`;
}

function joinList(items) {
  if (items.length <= 1) return items[0] || "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

function chooseSpelling(counts) {
  let chosen = "";
  let chosenCount = -1;
  let chosenLower = -1;
  for (const [spelling, count] of counts) {
    const lower = (spelling.match(/[a-z]/g) || []).length;
    const cleaner = cleanSpace(spelling);
    if (
      count > chosenCount ||
      (count === chosenCount && lower > chosenLower) ||
      (count === chosenCount && lower === chosenLower && cleaner.localeCompare(chosen) < 0)
    ) {
      chosen = cleaner;
      chosenCount = count;
      chosenLower = lower;
    }
  }
  return chosen;
}

function gradeLetters(rows, field, usual) {
  const present = new Set(rows.map((row) => row[field]).filter(Boolean));
  const known = usual.filter((grade) => present.has(grade));
  const other = [...present].filter((grade) => !usual.includes(grade)).sort((a, b) => a.localeCompare(b, "en"));
  return [...known, ...other];
}

function wearSpan(rows) {
  const nums = rows.map((row) => row.wearN).filter((value) => Number.isInteger(value));
  if (!nums.length) return { wearMin: null, wearMax: null, wearLabel: "Not reported" };
  const wearMin = Math.min(...nums);
  const wearMax = Math.max(...nums);
  return { wearMin, wearMax, wearLabel: wearRange(wearMin, wearMax) };
}

function indexLines(catalog) {
  const byKeptId = new Map();
  const lineBySourceId = new Map();
  for (const line of catalog?.lines || []) {
    for (const row of line.rows || []) byKeptId.set(row.id, { row, line });
    const sourceIds = line.sourceIds?.length ? line.sourceIds : (line.rows || []).map((row) => row.id);
    for (const id of sourceIds) {
      if (!lineBySourceId.has(id)) lineBySourceId.set(id, line);
    }
  }
  return { byKeptId, lineBySourceId };
}

function brandUrlFor(catalog, line) {
  const brand = (catalog?.brands || []).find((item) => item.slug === line.brandSlug);
  return brand?.url || `/brands/${line.brandSlug}/`;
}

function buildReport(catalog, ratings) {
  const { byKeptId, lineBySourceId } = indexLines(catalog);
  const groups = new Map();
  for (const raw of ratings || []) {
    const tireline = cleanSpace(raw?.tireline);
    const brand = cleanSpace(raw?.brand);
    if (!tireline.includes(OE_MARK) || !brand) continue;
    const id = Number(raw.id);
    const key = `${brandKey(brand)}\n${nameKey(tireline)}`;
    let group = groups.get(key);
    if (!group) {
      group = { nameKey: nameKey(tireline), spellings: new Map(), rows: [], line: null };
      groups.set(key, group);
    }
    group.spellings.set(tireline, (group.spellings.get(tireline) || 0) + 1);
    const kept = byKeptId.get(id);
    if (kept) {
      group.rows.push(kept.row);
      group.line = kept.line;
    } else if (!group.line && lineBySourceId.has(id)) {
      group.line = lineBySourceId.get(id);
    }
  }

  const lines = [];
  for (const group of groups.values()) {
    if (!group.line?.url) {
      const spelling = chooseSpelling(group.spellings);
      throw new Error(`No tire-line page for an (OE) line name: ${spelling}`);
    }
    const traction = gradeLetters(group.rows, "trac", USUAL_TRACTION);
    const temperature = gradeLetters(group.rows, "temp", USUAL_TEMPERATURE);
    const wear = wearSpan(group.rows);
    const lineName = nameKey(group.line.line) === group.nameKey ? group.line.line : chooseSpelling(group.spellings);
    lines.push({
      brand: group.line.brand,
      brandSlug: group.line.brandSlug,
      brandUrl: brandUrlFor(catalog, group.line),
      line: lineName,
      url: group.line.url,
      rowCount: group.rows.length,
      ...wear,
      traction,
      temperature,
      tractionLabel: traction.length ? joinList(traction) : "Not reported",
      temperatureLabel: temperature.length ? joinList(temperature) : "Not reported",
    });
  }
  lines.sort(
    (a, b) => a.brand.localeCompare(b.brand, "en") || a.line.localeCompare(b.line, "en") || a.url.localeCompare(b.url),
  );

  const bySlug = new Map();
  const brands = [];
  for (const line of lines) {
    let brand = bySlug.get(line.brandSlug);
    if (!brand) {
      brand = { name: line.brand, slug: line.brandSlug, url: line.brandUrl, lines: 0, rows: 0 };
      bySlug.set(line.brandSlug, brand);
      brands.push(brand);
    }
    brand.lines += 1;
    brand.rows += line.rowCount;
  }
  brands.sort((a, b) => b.lines - a.lines || a.name.localeCompare(b.name, "en"));

  const urlCounts = new Map();
  for (const line of lines) urlCounts.set(line.url, (urlCounts.get(line.url) || 0) + 1);
  let sharedNames = 0;
  let sharedPages = 0;
  for (const count of urlCounts.values()) {
    if (count > 1) {
      sharedPages += 1;
      sharedNames += count;
    }
  }

  return {
    lines,
    brands,
    lineCount: lines.length,
    rowCount: lines.reduce((sum, line) => sum + line.rowCount, 0),
    brandCount: brands.length,
    shared: { names: sharedNames, pages: sharedPages },
    verifiedAt: catalog?.meta?.verifiedAt || "",
    ratingsSource: catalog?.meta?.ratings?.source || "",
  };
}

export function oeLineNamesReport(catalog, ratings) {
  if (cache.report && cache.ratings === ratings && cache.catalog === catalog) return cache.report;
  const report = buildReport(catalog, ratings);
  cache.ratings = ratings;
  cache.catalog = catalog;
  cache.report = report;
  return report;
}

/** Compact rows for the sitemap hash. Dates and sentences stay out. */
export function oeLineNamesData(catalog, ratings) {
  return oeLineNamesReport(catalog, ratings).lines.map((line) => [
    line.brandSlug,
    line.line,
    line.url,
    line.rowCount,
    line.wearMin,
    line.wearMax,
    line.traction.join(","),
    line.temperature.join(","),
  ]);
}

export function oeStatuteRetrievedLabel(iso = OE_STATUTE_RETRIEVED) {
  return formatUtcDate(iso);
}

export const OE_STATUTE_LINK = "49 U.S.C. § 30102";

export function oeStatuteSourceAfter() {
  return ` (U.S. Government Publishing Office, United States Code, ${OE_STATUTE_EDITION} edition, retrieved ${oeStatuteRetrievedLabel()}).`;
}

export const OE_EMPTY_LINE = "No tire line in this pull has a line name that contains the literal text (OE).";

export function oeCountsSentence(report) {
  const verified = formatVerified(report.verifiedAt);
  if (!report.lineCount) {
    return `The NHTSA UTQG file verified ${verified} (UTC) has no tire line whose line name contains the literal text (OE).`;
  }
  return `The NHTSA UTQG file verified ${verified} (UTC) has ${noun(report.lineCount, "tire line")} whose line name contains the literal text (OE), on ${noun(report.rowCount, "size row")}, under ${noun(report.brandCount, "brand")}.`;
}

export function oeCaveatSentence() {
  return "The match is the characters (OE) in the line name. It does not say the tire was installed on a vehicle, and it does not name a vehicle.";
}

export function oeMatchRuleSentence() {
  return "A line name is listed only when it contains the exact characters (OE). A name that uses different letters or leaves out the parentheses is not listed.";
}

export function oeGroupingSentence() {
  return "A line is one brand string and one line name from the committed ratings, after letter case and spacing are normalized. Brand punctuation is ignored for the brand string, which is how brand pages are grouped. The line name keeps its punctuation. Size rows are the rows kept after exact duplicate grade rows are dropped. A line name stored under more than one brand is counted under each brand string. That is not evidence the tires are the same product.";
}

export function oeSharedPageSentence(report) {
  if (!report.shared.names) return "";
  const verb = report.shared.names === 1 ? "shares" : "share";
  return `${noun(report.shared.names, "line name")} on this list ${verb} ${noun(report.shared.pages, "tire-line page")}, because the tire-line address keeps letters and digits from the line name and drops the other characters. Each name is listed on its own row. The size-row count is the rows kept for that name.`;
}

export function oeTableCaption(report) {
  const verified = formatVerified(report.verifiedAt);
  return `Tire lines whose NHTSA line name contains the literal text (OE) in the file verified ${verified} (UTC). Order is brand, then line name. Size rows are kept after exact duplicate grade rows are dropped. Treadwear is the whole-number range on those rows. Traction and temperature are the letters stored on those rows.`;
}

export function oeBrandNote(report, brandSlug) {
  const lines = report.lines.filter((line) => line.brandSlug === brandSlug);
  if (!lines.length) return null;
  const rows = lines.reduce((sum, line) => sum + line.rowCount, 0);
  return {
    brand: lines[0].brand,
    lines: lines.length,
    rows,
    text: `NHTSA lists ${noun(lines.length, "tire line")} under ${lines[0].brand} whose line name contains the literal text (OE), on ${noun(rows, "size row")}.`,
  };
}

export function oeLineNamesCopy(report) {
  const parts = [
    OE_LINE_NAMES_HEADING,
    OE_DEFINITION_SENTENCE,
    OE_DEFINITION_QUOTE,
    OE_STATUTE_LEAD,
    OE_STATUTE_LINK,
    oeStatuteSourceAfter(),
    report.lineCount ? "" : OE_EMPTY_LINE,
    oeCountsSentence(report),
    oeCaveatSentence(),
    oeMatchRuleSentence(),
    oeGroupingSentence(),
    oeSharedPageSentence(report),
    oeTableCaption(report),
  ];
  for (const brand of report.brands) {
    const note = oeBrandNote(report, brand.slug);
    if (note) parts.push(note.text);
  }
  return parts.filter(Boolean);
}
