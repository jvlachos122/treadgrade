/**
 * Facts for /plants/<code>/ that can be computed from the committed
 * plant list and tire-recall rows.
 *
 * The manufacturer is the plant registrant, matched with registrantKey:
 * the same company-core equality the plant page already uses. A shared
 * first word is not a match. Campaigns are counted from the post-year
 * recall file named in meta, not from a stored total.
 *
 * A campaign is tied to a plant only when a recall row has a plant-code
 * or TIN-range field that names that code. Brand, line, filer, and
 * manufacturer text are not scanned. A missing field is not a guess.
 */
import { formatNumber } from "./format.js";
import { registrantKey } from "./plant-hubs.js";
import { formatNameList, nhtsaCampaignUrl } from "./recalls.js";

export const PLANT_RECALLS_HREF = "/recalls/";
export const PLANT_RECALL_HEADING = "Tire recalls filed by this registrant";
export const PLANT_COUNTRY_HEADING = "Other plant codes registered to this manufacturer in this country";
export const PLANT_RECALLS_LINK_LEAD = "The";
export const PLANT_RECALLS_LINK = "tire-recall page";
export const PLANT_RECALLS_LINK_TAIL = "lists the campaigns in that file.";
export const PLANT_DECODER_LINK = "The DOT decoder";
export const PLANT_DECODER_MIDDLE = "reads a TIN that starts with";
export const PLANT_DECODER_TAIL = "It does not say whether that TIN is in a recall.";
export const PLANT_LATEST_BEFORE = "The latest is campaign";
/** Leading comma and trailing space stay in the string so the date does not glue to "reported". */
export const PLANT_LATEST_AFTER = ", reported ";

const PLANT_OR_TIN_FIELDS = new Set([
  "plantcode",
  "plantcodes",
  "dotcode",
  "dotcodes",
  "dotplantcode",
  "dotplantcodes",
  "tin",
  "tins",
  "tinrange",
  "tinranges",
]);

const indexCache = new WeakMap();

export function recallSinceYear(source) {
  const match = String(source || "").match(/POST_(\d{4})/);
  if (!match) return null;
  const year = Number(match[1]);
  if (!Number.isInteger(year) || year < 1990 || year > 2100) return null;
  return year;
}

export function isPlantOrTinField(key) {
  const name = String(key || "")
    .replace(/[_-]/g, "")
    .toLowerCase();
  return PLANT_OR_TIN_FIELDS.has(name);
}

function codesInString(value) {
  const raw = String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/^DOT\s+/, "")
    .trim();
  if (!raw) return [];
  if (/^[A-Z0-9]{2,3}$/.test(raw)) return [raw];
  if (/^[A-Z0-9]{7,}$/.test(raw)) return [raw.slice(0, 3)];
  const range = raw.match(/^([A-Z0-9]{7,})\s*[-–—]\s*([A-Z0-9]{7,})$/);
  if (range) return [range[1].slice(0, 3), range[2].slice(0, 3)];
  if (raw.includes(",")) {
    const parts = raw
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length > 1 && parts.every((part) => /^[A-Z0-9]{2,3}$/.test(part))) return parts;
  }
  return [];
}

function codesInValue(value, depth = 0) {
  if (depth > 4 || value == null) return [];
  if (typeof value === "string") return codesInString(value);
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) return codesInString(String(value));
  if (Array.isArray(value)) return value.flatMap((item) => codesInValue(item, depth + 1));
  if (typeof value === "object") {
    const keys = ["plantCode", "plantCodes", "code", "codes", "tin", "tins", "tinRange", "tinRanges", "start", "end", "from", "to", "dotCode"];
    return keys.flatMap((key) => (Object.prototype.hasOwnProperty.call(value, key) ? codesInValue(value[key], depth + 1) : []));
  }
  return [];
}

function hasContent(value) {
  if (value == null) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.some((item) => hasContent(item));
  if (typeof value === "object") return Object.values(value).some((item) => hasContent(item));
  return false;
}

function publishedText(value) {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) return value.map((item) => publishedText(item)).filter(Boolean).join(", ");
  if (value && typeof value === "object") {
    if (hasContent(value.start) || hasContent(value.end)) {
      return [value.start, value.end].map((item) => publishedText(item)).filter(Boolean).join("–");
    }
    return ["plantCode", "code", "tin", "tinRange", "dotCode"]
      .map((key) => publishedText(value[key]))
      .filter(Boolean)
      .join(", ");
  }
  return "";
}

function publishedLabel(row) {
  const parts = [];
  for (const key of Object.keys(row).sort()) {
    if (!isPlantOrTinField(key)) continue;
    const text = publishedText(row[key]);
    if (text) parts.push(text);
  }
  return parts.join("; ");
}

function rowCarriesPlantOrTin(row) {
  if (!row || typeof row !== "object") return false;
  return Object.keys(row).some((key) => isPlantOrTinField(key) && hasContent(row[key]));
}

export function indexRecallPlantTies(rows) {
  const byCode = new Map();
  let carries = false;
  for (const row of rows || []) {
    if (!rowCarriesPlantOrTin(row)) continue;
    carries = true;
    if (!row.campaign) continue;
    const codes = new Set();
    for (const key of Object.keys(row)) {
      if (!isPlantOrTinField(key)) continue;
      for (const code of codesInValue(row[key])) codes.add(code);
    }
    const label = publishedLabel(row);
    for (const code of codes) {
      if (!byCode.has(code)) byCode.set(code, new Map());
      const campaigns = byCode.get(code);
      const existing = campaigns.get(row.campaign);
      const reportDate = row.reportDate || "";
      if (!existing) {
        campaigns.set(row.campaign, { campaign: row.campaign, reportDate, label });
        continue;
      }
      if (reportDate > existing.reportDate) existing.reportDate = reportDate;
      if (label && label !== existing.label) {
        const labels = new Set(`${existing.label}; ${label}`.split("; ").filter(Boolean));
        existing.label = [...labels].sort().join("; ");
      }
    }
  }
  return { carries, byCode };
}

function tiesFor(rows) {
  if (!rows || typeof rows !== "object") return indexRecallPlantTies(rows || []);
  if (!indexCache.has(rows)) indexCache.set(rows, indexRecallPlantTies(rows));
  return indexCache.get(rows);
}

/** "unrecorded", "none", or [campaign, reportDate, label] tuples. */
export function tieRecord(index, code) {
  const key = String(code || "").trim().toUpperCase();
  if (!index?.carries) return "unrecorded";
  const campaigns = index.byCode.get(key);
  if (!campaigns || !campaigns.size) return "none";
  return [...campaigns.values()]
    .sort((a, b) => b.reportDate.localeCompare(a.reportDate) || b.campaign.localeCompare(a.campaign))
    .map((row) => [row.campaign, row.reportDate, row.label]);
}

function countSentence(count, names, year) {
  const since = year ? ` since ${year}` : "";
  if (!count) return `The tire-recall file lists no tire campaign filed by this registrant${since}.`;
  const noun = count === 1 ? "campaign" : "campaigns";
  const who = names.length ? ` filed by ${formatNameList(names)}` : "";
  return `The tire-recall file lists ${formatNumber(count)} tire ${noun}${who}${since}.`;
}

function tieSentence(kind, code) {
  if (kind === "named") {
    return `These committed recall rows name plant code ${code}. The name is the value stored on the row. It is not a guess from the brand or the line, and it does not say that plant built the recalled tires.`;
  }
  if (kind === "none") {
    return `NHTSA's recall files do not tie a campaign to plant code ${code}. Rows that record a plant code or a TIN range do not name ${code}.`;
  }
  return `NHTSA's recall files do not tie a campaign to plant code ${code}. The committed rows do not record a plant code or a TIN range.`;
}

function tieCaption(code) {
  return `Tire recall campaigns whose committed row names plant code ${code}. The campaign number links to that campaign on NHTSA.`;
}

export function existingPlantUrl(plant) {
  const code = String(plant?.code || "")
    .trim()
    .toLowerCase();
  if (!code || !/^[a-z0-9]+$/.test(code)) return "";
  const expected = `/plants/${code}/`;
  return plant?.url === expected ? expected : "";
}

export function countryPlantMates(plant, plants) {
  const key = registrantKey(plant?.name);
  const countryKey = plant?.countryKey || "";
  if (!key || !countryKey) return [];
  const mates = [];
  for (const other of plants || []) {
    if (!other || other.code === plant.code) continue;
    if ((other.countryKey || "") !== countryKey) continue;
    if (registrantKey(other.name) !== key) continue;
    const url = existingPlantUrl(other);
    if (!url) continue;
    mates.push({
      code: other.code,
      url,
      city: other.city || "",
      country: other.country || "",
    });
  }
  mates.sort((a, b) => a.code.localeCompare(b.code));
  return mates;
}

export function countryMateSentence(plant, mates) {
  if (!plant?.country) {
    return "This plant record does not include a country, so this page does not list other codes by country.";
  }
  if (!mates.length) {
    return `No other plant code in this list uses this registrant name in ${plant.country}.`;
  }
  const noun = mates.length === 1 ? "record uses" : "records use";
  return `${formatNumber(mates.length)} other ${noun} this registrant name in ${plant.country}.`;
}

export function summarizeManufacturerRecalls(rows, fileYear) {
  const list = (rows || []).filter((row) => row && row.campaign && row.reportDate);
  const year = Number.isInteger(fileYear) ? fileYear : null;
  const floor = year ? `${year}-01-01` : "";
  const filerNames = [];
  const seenFilers = new Set();
  const campaigns = new Map();
  let excludedCount = 0;
  for (const row of list) {
    if (floor && row.reportDate < floor) {
      excludedCount += 1;
      continue;
    }
    if (row.filer && !seenFilers.has(row.filer)) {
      seenFilers.add(row.filer);
      filerNames.push(row.filer);
    }
    const existing = campaigns.get(row.campaign);
    if (!existing || row.reportDate > existing.reportDate) {
      campaigns.set(row.campaign, { campaign: row.campaign, reportDate: row.reportDate });
    }
  }
  const latestRow = [...campaigns.values()].sort(
    (a, b) => b.reportDate.localeCompare(a.reportDate) || b.campaign.localeCompare(a.campaign),
  )[0];
  const latest = latestRow
    ? { campaign: latestRow.campaign, reportDate: latestRow.reportDate, href: nhtsaCampaignUrl(latestRow.campaign) }
    : null;
  return {
    campaignCount: campaigns.size,
    filerNames,
    statedYear: year,
    excludedCount,
    latest,
    countSentence: countSentence(campaigns.size, filerNames, year),
    excludedSentence:
      year && excludedCount
        ? `${formatNumber(excludedCount)} ${excludedCount === 1 ? "row is" : "rows are"} dated before ${year} and ${excludedCount === 1 ? "is" : "are"} not in that count.`
        : "",
  };
}

export function buildPlantPageFacts(plant, { recalls = [], allRows = [], plants = [], sinceYear = null } = {}) {
  const code = String(plant?.code || "")
    .trim()
    .toUpperCase();
  const summary = summarizeManufacturerRecalls(recalls, sinceYear);
  const record = tieRecord(tiesFor(allRows), code);
  const tieKind = Array.isArray(record) ? "named" : record;
  const named = Array.isArray(record)
    ? record.map(([campaign, reportDate, label]) => ({
        campaign,
        reportDate,
        label,
        href: nhtsaCampaignUrl(campaign),
      }))
    : [];
  const countryMates = countryPlantMates(plant, plants);
  return {
    ...summary,
    tieKind,
    tieSentence: tieSentence(tieKind, code),
    tieCaption: tieKind === "named" ? tieCaption(code) : "",
    named,
    countryMates,
    countrySentence: countryMateSentence(plant, countryMates),
  };
}

export function plantDatasetSources(jsonLd, recallSource) {
  return (jsonLd || []).map((node) => {
    if (!node || node["@type"] !== "Dataset" || !recallSource) return node;
    const based = Array.isArray(node.isBasedOn) ? [...node.isBasedOn] : node.isBasedOn ? [node.isBasedOn] : [];
    if (based.includes(recallSource)) return node;
    return { ...node, isBasedOn: [...based, recallSource] };
  });
}
