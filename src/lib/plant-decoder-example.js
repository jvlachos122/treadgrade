/**
 * Static worked TIN for one plant page. The plant code comes from that
 * page's NHTSA record. The date digits and the six middle symbols are a
 * labeled example, not a tire from the plant. Decoding goes through
 * decodeTin, the same parser as /decoder/.
 */
import { ageSpan, ageTodaySentence, formatAgeSpan } from "./dot-age.js";
import { formatUtcDate, formatUtcDay } from "./format.js";
import { decodeTin, indexPlants } from "./tin.js";

/** Example week 23 of 2019. Not a claim about a tire molded at the plant. */
export const PLANT_EXAMPLE_DATE = "2319";
/** Stand-in manufacturer symbols so the example has a current TIN length. */
export const PLANT_EXAMPLE_MIDDLE = "ABCDEF";

function utcDay(now) {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) throw new Error("Plant example needs a date");
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function plantExampleTin(code) {
  const plantCode = String(code || "")
    .trim()
    .toUpperCase();
  if (!plantCode) throw new Error("Plant example needs a code");
  return ["DOT", plantCode, PLANT_EXAMPLE_MIDDLE, PLANT_EXAMPLE_DATE].join(" ");
}

export function plantTinExample(plant, plants, now = new Date()) {
  const code = String(plant?.code || "")
    .trim()
    .toUpperCase();
  const tin = plantExampleTin(code);
  const day = utcDay(now);
  const result = decodeTin(tin, indexPlants(plants), day);
  const candidate =
    result.date?.style === "four" && result.date.candidates.length === 1 ? result.date.candidates[0] : null;
  if (!candidate?.validWeek) throw new Error(`Plant example date did not decode for ${code}`);
  const match = (result.matches || []).find((item) => String(item.code || "").toUpperCase() === code) || null;
  const asOfIso = day.toISOString().slice(0, 10);
  const span = formatAgeSpan(ageSpan(candidate.start, candidate.end, day));
  const warnNotes = (result.notes || [])
    .filter((note) => note.level === "warn" || note.level === "error")
    .map((note) => note.text);
  const unmatchedNote = warnNotes[0]
    ? `NHTSA lists plant code ${code} on this page. ${warnNotes[0]}`
    : `The shared decoder did not keep ${code} as this plant code on the example TIN.`;
  return {
    tin,
    code,
    plantName: plant.name || "",
    plantUrl: plant.url || "",
    matched: Boolean(match),
    matchNote: match
      ? `The shared decoder matches plant code ${code} to this page's NHTSA record.`
      : unmatchedNote,
    week: candidate.week,
    year: candidate.year,
    startLabel: formatUtcDay(candidate.start),
    endLabel: formatUtcDay(candidate.end),
    ageText: ageTodaySentence(span),
    asOfIso,
    asOfLabel: formatUtcDate(asOfIso),
    middleNote:
      "The six symbols between the plant code and the date are a stand-in, not a manufacturer code copied from a tire.",
    dateNote: `Week ${candidate.week} of ${candidate.year} is an example date, not a tire from this plant.`,
    warnNotes,
    format: result.format,
    plantCodeRead: result.plantCode,
  };
}
