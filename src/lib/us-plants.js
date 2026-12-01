import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { catalog } from "./catalog.js";
import { cleanSpace, formatNumber, formatUtcDate, formatVerified } from "./format.js";

/**
 * United States rows from the committed vPIC plant file, split by a
 * committed citation list. A row is verified only when that list names the
 * same code, city, and state, and the vPIC name still contains the company
 * token. Anything else stays unverified. Counts are computed here.
 * The note uses the vPIC name only.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = join(root, "data", "us-plant-verification.json");

const BANNED = /\b(best|recommend(?:ed|s|ing)?)\b/i;
const RETREAD_NAME = /\bre-?tread(?:s|ing|er|ers)?\b/i;

const STATE_KEY = {
  alabama: "alabama",
  al: "alabama",
  georgia: "georgia",
  ga: "georgia",
  illinois: "illinois",
  il: "illinois",
  indiana: "indiana",
  in: "indiana",
  iowa: "iowa",
  ia: "iowa",
  kansas: "kansas",
  ks: "kansas",
  mississippi: "mississippi",
  ms: "mississippi",
  "north carolina": "north carolina",
  nc: "north carolina",
  ohio: "ohio",
  oh: "ohio",
  oklahoma: "oklahoma",
  ok: "oklahoma",
  "south carolina": "south carolina",
  sc: "south carolina",
  tennessee: "tennessee",
  tn: "tennessee",
  virginia: "virginia",
  va: "virginia",
};

function cityKey(value) {
  return cleanSpace(value).toLowerCase();
}

export function stateKey(value) {
  const key = cleanSpace(value).toLowerCase().replace(/\./g, "");
  return STATE_KEY[key] || "";
}

function isIsoDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function retreadNote(name) {
  return RETREAD_NAME.test(name || "") ? "vPIC name indicates retreading." : "";
}

export function loadUsPlantEntries(file = FILE) {
  const raw = JSON.parse(readFileSync(file, "utf8"));
  if (!raw || !Array.isArray(raw.rows)) throw new Error("us-plant-verification.json needs a rows array");
  const seen = new Set();
  return raw.rows.map((row) => {
    const code = cleanSpace(row.code).toUpperCase();
    if (!/^[A-Z0-9]{2,3}$/.test(code)) throw new Error(`bad verification code ${row.code}`);
    if (seen.has(code)) throw new Error(`duplicate verification ${code}`);
    seen.add(code);
    const source = cleanSpace(row.source);
    if (!/^https:\/\/\S+$/.test(source)) throw new Error(`bad verification source ${code}`);
    const checked = cleanSpace(row.checked);
    if (!isIsoDay(checked)) throw new Error(`bad verification date ${code}`);
    const city = cleanSpace(row.city);
    const state = cleanSpace(row.state);
    if (!city || !stateKey(state)) throw new Error(`bad verification place ${code}`);
    const nameIncludes = cleanSpace(row.nameIncludes);
    if (nameIncludes.length < 3) throw new Error(`bad verification name ${code}`);
    const sourceLabel = cleanSpace(row.sourceLabel);
    if (!sourceLabel) throw new Error(`bad verification label ${code}`);
    if (BANNED.test(sourceLabel)) throw new Error(`banned word in verification label ${code}`);
    return { code, city, state, nameIncludes, source, sourceLabel, checked };
  });
}

export function verificationMatches(plant, entry) {
  if (!plant || !entry) return false;
  if (plant.code !== entry.code) return false;
  if (plant.countryKey !== "united-states") return false;
  if (!cityKey(plant.city) || cityKey(plant.city) !== cityKey(entry.city)) return false;
  if (!stateKey(plant.state) || stateKey(plant.state) !== stateKey(entry.state)) return false;
  const name = String(plant.name || "").toLowerCase();
  if (!name.includes(entry.nameIncludes.toLowerCase())) return false;
  return true;
}

function plantPageUrl(plant) {
  const url = plant.url || "";
  return url.startsWith("/plants/") ? url : "";
}

function toRow(plant, entry) {
  return {
    code: plant.code,
    oldCode: plant.oldCode || "",
    name: plant.name,
    city: plant.city || "",
    state: plant.state || "",
    status: plant.status || "Not stated",
    url: plantPageUrl(plant),
    sourceUrl: entry ? entry.source : "",
    sourceLabel: entry ? entry.sourceLabel : "",
    checked: entry ? entry.checked : "",
    note: retreadNote(plant.name),
  };
}

export function usPlantSentences({ usCount, activeCount, verifiedCount, unverifiedCount }) {
  const noun = usCount === 1 ? "record" : "records";
  const sentences = [
    `NHTSA's equipment plant list has ${formatNumber(usCount)} ${noun} with a United States address.`,
    `vPIC marks ${formatNumber(activeCount)} of those records Active.`,
  ];
  if (verifiedCount === 0) {
    sentences.push("TreadGrade has not verified any of those records against a public source, so the table is the vPIC list only.");
  } else {
    sentences.push(
      `A public source matches the company and city on ${formatNumber(verifiedCount)} of those records, and the other ${formatNumber(unverifiedCount)} are historic or unverified as listed by NHTSA vPIC.`,
    );
  }
  return sentences;
}

export function usPlantSection(plants, entries) {
  const us = (plants || []).filter((plant) => plant.countryKey === "united-states");
  const byCode = new Map();
  for (const entry of entries || []) {
    if (byCode.has(entry.code)) throw new Error(`duplicate verification ${entry.code}`);
    byCode.set(entry.code, entry);
  }
  const verified = [];
  const unverified = [];
  for (const plant of us) {
    const entry = byCode.get(plant.code);
    if (entry && verificationMatches(plant, entry)) verified.push(toRow(plant, entry));
    else unverified.push(toRow(plant, null));
  }
  const byCodeSort = (a, b) => a.code.localeCompare(b.code);
  verified.sort(byCodeSort);
  unverified.sort(byCodeSort);
  const activeCount = us.filter((plant) => plant.status === "Active").length;
  const checked = verified.reduce((max, row) => (row.checked > max ? row.checked : max), "");
  const counts = {
    usCount: us.length,
    activeCount,
    verifiedCount: verified.length,
    unverifiedCount: unverified.length,
  };
  return {
    ...counts,
    verified,
    unverified,
    checked,
    sentences: usPlantSentences(counts),
  };
}

export function usPlantNotes(section, verifiedAt) {
  const nhtsa = formatVerified(verifiedAt);
  const checked = section.checked ? formatUtcDate(section.checked) : "";
  const source = checked
    ? `Source: NHTSA vPIC equipment plant list, last updated ${nhtsa} (UTC). Linked verification sources were checked ${checked} (UTC).`
    : `Source: NHTSA vPIC equipment plant list, last updated ${nhtsa} (UTC).`;
  return {
    source,
    filter: "The country menu on the plant table includes United States.",
    scope:
      "A verified row means the linked page names that company and that city. It is not a list of brands, and a row without a link is not verified by TreadGrade.",
    retread: "The note column is filled only when the vPIC name itself indicates retreading.",
    unverifiedLabel: "These rows are not verified by TreadGrade.",
  };
}

export function usPlantCaptions(section, verifiedAt) {
  const nhtsa = formatVerified(verifiedAt);
  const checked = section.checked ? ` Sources checked ${formatUtcDate(section.checked)} (UTC).` : "";
  return {
    verified: `US tire plant codes whose company and city match a public source.${checked} NHTSA's plant list was verified ${nhtsa} (UTC).`,
    unverified: `US plant codes from NHTSA vPIC that TreadGrade has not verified. The status field is the value vPIC stored. NHTSA's plant list was verified ${nhtsa} (UTC).`,
  };
}

export function usPlantModel(plants = catalog.plants, entries = loadUsPlantEntries()) {
  return usPlantSection(plants, entries);
}
