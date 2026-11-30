import { formatNumber, formatUtcDate, formatVerified, wearRange } from "./format.js";
import { rowQuality } from "./grade-quality.js";
import { ratingsTableHref } from "./ratings-table.js";

/**
 * Low treadwear on the existing guide, at
 * /guides/treadwear-numbers/#low-treadwear. This module does not add a route.
 *
 * Rule text is 49 CFR 575.104 as returned by the eCFR versioner for the
 * title issue date 2026-11-25, retrieved on ECFR_RETRIEVED. Paragraph
 * (d)(2)(i) sets the grade. Figure 2 is the buyer explanation. Paragraph
 * (e)(2)(ii) names the course monitoring tires. The note to paragraph
 * (e)(2)(ix)(C) names the ASTM F2493 tire as that course monitoring tire.
 * Paragraph (e)(2)(ix)(F) rounds the percentage down to a multiple of 20.
 *
 * Counts are grade rows on the catalog, after exact duplicate grade rows
 * are dropped. They are computed at build time. Do not hard-code them.
 * Treadwear 0, any other non-positive number, and an invalid row are
 * counted in the data-quality note and left out of the ranking. That is
 * the same usable-treadwear rule as the known-errors page: a positive
 * whole number with the usual traction and temperature letters.
 *
 * 40, 100, and 200 are cutoffs this section uses to describe the file.
 * They are not thresholds named in 49 CFR 575.104.
 *
 * Tire Review text is one sentence from "UTQG Ratings Unfurled" (Rich
 * Ashley, December 1, 2015). The article's mileage rule of thumb is not
 * repeated here.
 */

export const LOW_TREADWEAR_ID = "low-treadwear";
export const LOW_TREADWEAR_HEADING = "Low treadwear grades (40-200): what they mean";
export const TREADWEAR_NUMBERS_PATH = "/guides/treadwear-numbers/";
export const LOW_TREADWEAR_HREF = `${TREADWEAR_NUMBERS_PATH}#${LOW_TREADWEAR_ID}`;

export const LOW_TREADWEAR_MAX = 200;
export const LOW_TREADWEAR_TIGHT = 100;
export const LOW_TREADWEAR_EXAMPLE = 40;
export const LOW_LINE_LIMIT = 25;

export const ECFR_TREADWEAR_URL =
  "https://www.ecfr.gov/current/title-49/subtitle-B/chapter-V/part-575/section-575.104";
export const ECFR_RETRIEVED = "2026-11-29";

export const HIGHEST_TREADWEAR_PATH = "/lists/highest-treadwear/";
export const UTQG_GRADES_PATH = "/guides/utqg-grades/";
export const TEMPERATURE_GRADES_HREF = "/guides/utqg-grades/#temperature-grades";
export const TRACTION_GRADES_PATH = "/guides/traction-grades/";
export const TREADWEAR_VS_TRACTION_PATH = "/guides/treadwear-vs-traction/";
export const RATINGS_PATH = "/ratings/";
export const METHODOLOGY_PATH = "/methodology/";
export const KNOWN_ERRORS_INVALID_HREF = "/methodology/known-errors/#invalid-fields";

export const TIRE_REVIEW_URL = "https://www.tirereview.com/utqg-ratings-unfurled/";
export const TIRE_REVIEW_PUBLISHED = "2015-12-01";
export const TIRE_REVIEW_LOW_QUOTE =
  "Under-rating a tire's treadwear is common with ultra-high performance and R-compound tires.";

/** Verdicts this section must not use. */
export const BANNED_LOW_WORD = /\b(best|recommend(?:ed|s|ing)?)\b/i;

/** Paragraph (d)(2)(i). */
export const TREADWEAR_GRADE_RULE =
  "Each tire shall be graded for treadwear performance with the word “TREADWEAR” followed by a number of two or three digits representing the tire's grade for treadwear, expressed as a percentage of the NHTSA nominal treadwear value, when tested in accordance with the conditions and procedures specified in paragraph (e) of this section. Treadwear grades shall be expressed in multiples of 20 (for example, 80, 120, 160).";

/** Figure 2, treadwear explanation. */
export const FIGURE_2_TREADWEAR =
  "The treadwear grade is a comparative rating based on the wear rate of the tire when tested under controlled conditions on a specified government test course. For example, a tire graded 150 would wear one and one-half (1 1/2) times as well on the government course as a tire graded 100. The relative performance of tires depends upon the actual conditions of their use, however, and may depart significantly from the norm due to variations in driving habits, service practices and differences in road characteristics and climate.";

/** Paragraph (e)(2)(ii). */
export const COURSE_MONITORING_QUOTE =
  "Treadwear grades are evaluated by first measuring the performance of a candidate tire on the government test course, and then correcting the projected mileages obtained to account for environmental variations on the basis of the performance of the course monitoring tires run in the same convoy.";

/** Note to paragraph (e)(2)(ix)(C). */
export const CMT_NOTE_QUOTE =
  "The ASTM F2493 standard reference test tire is the course monitoring tire (CMT).";

/** Paragraph (e)(2)(ix)(F). */
export const ROUND_OFF_QUOTE = "Round off the percentage to the nearest lower 20-point increment.";

const EXACT_GRADES = [LOW_TREADWEAR_EXAMPLE, LOW_TREADWEAR_TIGHT, LOW_TREADWEAR_MAX];

function noun(count, singular, plural = `${singular}s`) {
  return `${formatNumber(count)} ${count === 1 ? singular : plural}`;
}

export function ecfrRetrievedLabel(iso = ECFR_RETRIEVED) {
  return formatUtcDate(iso);
}

export function tireReviewPublishedLabel(iso = TIRE_REVIEW_PUBLISHED) {
  return formatUtcDate(iso);
}

/**
 * A row that can be ranked. Treadwear 0, a blank, a non-whole number, and a
 * traction or temperature letter outside the usual grades stay out.
 */
export function usableTreadwear(row) {
  return rowQuality(row).kind === "ok" && Number.isInteger(row?.wearN) && row.wearN > 0;
}

function compareLines(a, b) {
  return a.min - b.min || a.brand.localeCompare(b.brand, "en") || a.line.localeCompare(b.line, "en");
}

export function lowRatingsHref(maxGrade) {
  return ratingsTableHref({ wearMax: String(maxGrade), quality: "hide", sort: "wear-asc" });
}

export function exactGradeHref(grade) {
  return ratingsTableHref({ wearMin: String(grade), wearMax: String(grade), quality: "hide" });
}

/**
 * Every figure is counted from the catalog. `limit` caps the table.
 * The default is the lowest 25 lines. A line's sort key is its lowest
 * usable treadwear. The same number breaks the tie by brand, then line name.
 */
export function lowTreadwearReport(catalog, limit = LOW_LINE_LIMIT) {
  let rows200 = 0;
  let rows100 = 0;
  const lines200 = new Set();
  const lines100 = new Set();
  let zeroRows = 0;
  let otherNonPositive = 0;
  let invalidRows = 0;
  let missingRows = 0;
  let lowest = null;
  const exact = new Map(EXACT_GRADES.map((grade) => [grade, { grade, rows: 0, lines: new Set() }]));
  const qualifying = [];

  for (const line of catalog?.lines || []) {
    const usable = [];
    for (const row of line.rows || []) {
      const quality = rowQuality(row);
      if (row.wearN === 0) zeroRows += 1;
      else if (row.wearN != null && row.wearN < 0) otherNonPositive += 1;
      if (quality.kind === "invalid") invalidRows += 1;
      else if (quality.reasons.includes("no treadwear number")) missingRows += 1;

      if (!usableTreadwear(row)) continue;
      usable.push(row.wearN);
      if (lowest == null || row.wearN < lowest) lowest = row.wearN;
      if (row.wearN <= LOW_TREADWEAR_MAX) {
        rows200 += 1;
        lines200.add(line.url);
      }
      if (row.wearN <= LOW_TREADWEAR_TIGHT) {
        rows100 += 1;
        lines100.add(line.url);
      }
      const bucket = exact.get(row.wearN);
      if (bucket) {
        bucket.rows += 1;
        bucket.lines.add(line.url);
      }
    }
    if (!usable.length) continue;
    const min = Math.min(...usable);
    if (min > LOW_TREADWEAR_MAX) continue;
    const max = Math.max(...usable);
    qualifying.push({
      brand: line.brand,
      line: line.line,
      url: line.url,
      min,
      max,
      atMin: usable.filter((value) => value === min).length,
      span: wearRange(min, max),
    });
  }

  qualifying.sort(compareLines);
  const cap = Number.isInteger(limit) && limit > 0 ? limit : 0;
  return {
    maxGrade: LOW_TREADWEAR_MAX,
    tightGrade: LOW_TREADWEAR_TIGHT,
    exampleGrade: LOW_TREADWEAR_EXAMPLE,
    lineLimit: cap,
    rowsAtOrBelow200: rows200,
    linesAtOrBelow200: lines200.size,
    rowsAtOrBelow100: rows100,
    linesAtOrBelow100: lines100.size,
    qualifyingLines: qualifying.length,
    lines: qualifying.slice(0, cap),
    lowest,
    zeroRows,
    otherNonPositive,
    invalidRows,
    missingRows,
    exact: [...exact.values()].map((item) => ({ grade: item.grade, rows: item.rows, lines: item.lines.size })),
    verifiedAt: catalog?.meta?.verifiedAt || "",
    ratingsSource: catalog?.meta?.ratings?.source || "",
    ratings200: lowRatingsHref(LOW_TREADWEAR_MAX),
    ratings100: lowRatingsHref(LOW_TREADWEAR_TIGHT),
  };
}

/** Compact rows for the sitemap hash. Dates and formatted labels stay out. */
export function lowTreadwearData(catalog) {
  const report = lowTreadwearReport(catalog);
  return {
    rows200: report.rowsAtOrBelow200,
    lines200: report.linesAtOrBelow200,
    rows100: report.rowsAtOrBelow100,
    lines100: report.linesAtOrBelow100,
    lowest: report.lowest,
    zero: report.zeroRows,
    missing: report.missingRows,
    invalid: report.invalidRows,
    other: report.otherNonPositive,
    exact: report.exact.map((item) => [item.grade, item.rows, item.lines]),
    lines: report.lines.map((line) => [line.url, line.min, line.atMin, line.max]),
  };
}

export function lowTreadwearAnswer() {
  return [
    "Under 49 CFR 575.104, a treadwear grade is a number of two or three digits, in multiples of 20, expressed as a percentage of the NHTSA nominal treadwear value from the government test course.",
    "Figure 2 says a tire graded 150 would wear one and one-half (1 1/2) times as well on the government course as a tire graded 100, and paragraph (e) corrects that course result on the basis of the course monitoring tires run in the same convoy.",
    "A lower grade is a lower place on that scale, and the grade is not miles.",
  ];
}

export function lowTreadwearScopeNote() {
  return `This section uses ${LOW_TREADWEAR_EXAMPLE}, ${LOW_TREADWEAR_TIGHT}, and ${LOW_TREADWEAR_MAX} to describe the file. None of those numbers is a threshold named in 49 CFR 575.104. The rule requires grades in multiples of 20. Whole numbers in the file that are not multiples of 20 are shown as published.`;
}

export function lowTreadwearCountsParagraph(report) {
  const lowest =
    report.lowest == null
      ? "This pull has no usable treadwear."
      : `The lowest usable treadwear in this file is ${report.lowest}.`;
  return `In the NHTSA UTQG file verified ${formatVerified(report.verifiedAt)} (UTC), usable treadwear of ${report.maxGrade} or below is ${noun(report.rowsAtOrBelow200, "grade row")} on ${noun(report.linesAtOrBelow200, "tire line")}, and usable treadwear of ${report.tightGrade} or below is ${noun(report.rowsAtOrBelow100, "grade row")} on ${noun(report.linesAtOrBelow100, "tire line")}. ${lowest} A grade row is a row kept after exact duplicate grade rows are dropped. Usable treadwear is a positive whole number with traction AA, A, B, or C and temperature A, B, or C.`;
}

export function lowTreadwearQualityNote(report) {
  if (!report.zeroRows && !report.otherNonPositive && !report.invalidRows && !report.missingRows) {
    return "Every grade row in this pull has a positive whole-number treadwear and usual traction and temperature letters. None are left out for treadwear 0, another non-positive number, or an invalid value.";
  }
  const sentences = [];
  if (report.zeroRows) {
    const verb = report.zeroRows === 1 ? "has" : "have";
    sentences.push(`${noun(report.zeroRows, "grade row")} ${verb} treadwear 0.`);
  }
  if (report.otherNonPositive) {
    const verb = report.otherNonPositive === 1 ? "has" : "have";
    sentences.push(`${noun(report.otherNonPositive, "grade row")} ${verb} a treadwear number below 0.`);
  }
  if (report.invalidRows) {
    const verb = report.invalidRows === 1 ? "is" : "are";
    sentences.push(
      `${noun(report.invalidRows, "grade row")} ${verb} invalid, because treadwear is not a whole number or traction or temperature is outside the usual letters.`,
    );
  }
  if (report.missingRows) {
    const verb = report.missingRows === 1 ? "has" : "have";
    sentences.push(
      `${noun(report.missingRows, "grade row")} ${verb} no treadwear number, with usual traction and temperature letters.`,
    );
  }
  sentences.push("Those rows are not ranked. They stay on the tire-line page.");
  return sentences.join(" ");
}

export function lowTreadwearCountRows(report) {
  return [
    [`Treadwear of ${report.maxGrade} or below`, report.rowsAtOrBelow200, report.linesAtOrBelow200],
    [`Treadwear of ${report.tightGrade} or below`, report.rowsAtOrBelow100, report.linesAtOrBelow100],
  ];
}

export function lowTreadwearCountsCaption(report) {
  return `Usable treadwear of ${report.maxGrade} or below, and of ${report.tightGrade} or below, in the NHTSA UTQG file verified ${formatVerified(report.verifiedAt)} (UTC). Grade rows are the rows kept after exact duplicate grade rows are dropped. Treadwear of ${report.tightGrade} or below is included in treadwear of ${report.maxGrade} or below. Treadwear 0 and other non-positive or invalid rows are left out.`;
}

export function lowTreadwearLinesIntro(report) {
  if (!report.qualifyingLines) {
    return `No tire line in this pull has a usable treadwear of ${report.maxGrade} or below.`;
  }
  return `The table lists ${noun(report.lines.length, "tire line")} with the lowest usable treadwear, out of ${noun(report.qualifyingLines, "tire line")} with usable treadwear of ${report.maxGrade} or below. A line with a lower number comes first. Lines with the same number are ordered by brand and line name. The lowest number is the lowest usable treadwear on that line. Usable treadwear on the line can include a higher number.`;
}

export function lowTreadwearLinesCaption(report) {
  return `The ${formatNumber(report.lines.length)} tire lines with the lowest usable treadwear of ${report.maxGrade} or below in the NHTSA UTQG file verified ${formatVerified(report.verifiedAt)} (UTC). ${formatNumber(report.qualifyingLines)} tire lines have at least one such grade row. Order is that lowest treadwear, then brand and line name.`;
}

function exactOf(report, grade) {
  return report.exact.find((item) => item.grade === grade) || { grade, rows: 0, lines: 0 };
}

function exactSentence(item) {
  if (!item.rows) return `NHTSA lists no usable grade row at treadwear ${item.grade} in this pull.`;
  return `NHTSA lists ${noun(item.rows, "usable grade row")} at treadwear ${item.grade}, on ${noun(item.lines, "tire line")}.`;
}

export function lowTreadwearFaqs(report) {
  const grade40 = exactOf(report, LOW_TREADWEAR_EXAMPLE);
  const grade100 = exactOf(report, LOW_TREADWEAR_TIGHT);
  const grade200 = exactOf(report, LOW_TREADWEAR_MAX);
  return [
    {
      name: "What does a treadwear grade of 40 mean?",
      text: `A treadwear grade of 40 is a multiple of 20, the increment 49 CFR 575.104 requires, expressed as a percentage of the NHTSA nominal treadwear value. Figure 2 says a tire graded 150 would wear one and one-half (1 1/2) times as well on the government course as a tire graded 100, and paragraph (e) uses the course monitoring tires in the same convoy to correct that course result. 40 is a lower number on that scale. It is not miles. ${exactSentence(grade40)} 40 is not a threshold named in 49 CFR 575.104.`,
    },
    {
      name: "What does a treadwear grade of 100 mean?",
      text: `Figure 2 of 49 CFR 575.104 says a tire graded 150 would wear one and one-half (1 1/2) times as well on the government course as a tire graded 100. A grade of 100 is that example's comparison point, and it is a percentage of the NHTSA nominal treadwear value, not miles. ${exactSentence(grade100)} 100 is not a threshold named in 49 CFR 575.104.`,
    },
    {
      name: "How many grade rows does NHTSA list at treadwear of 200 or below?",
      text: `NHTSA lists ${noun(report.rowsAtOrBelow200, "usable grade row")} with treadwear of ${report.maxGrade} or below, on ${noun(report.linesAtOrBelow200, "tire line")}. ${noun(report.rowsAtOrBelow100, "usable grade row")} of those rows ${report.rowsAtOrBelow100 === 1 ? "is" : "are"} at treadwear of ${report.tightGrade} or below, on ${noun(report.linesAtOrBelow100, "tire line")}. ${exactSentence(grade200)} The table on this page lists ${noun(report.lines.length, "tire line")} with the lowest usable treadwear. Treadwear 0 and other non-positive or invalid rows are left out. 200 is not a threshold named in 49 CFR 575.104.`,
    },
  ];
}

export function withLowTreadwearFaqs(nodes, report) {
  const faqs = lowTreadwearFaqs(report);
  return (nodes || []).map((node) => {
    if (node["@type"] !== "FAQPage") return node;
    const mainEntity = Array.isArray(node.mainEntity) ? node.mainEntity : [];
    return {
      ...node,
      mainEntity: [
        ...mainEntity,
        ...faqs.map((item) => ({
          "@type": "Question",
          name: item.name,
          acceptedAnswer: { "@type": "Answer", text: item.text },
        })),
      ],
    };
  });
}

export function lowTreadwearText(report) {
  const faqs = lowTreadwearFaqs(report);
  return [
    LOW_TREADWEAR_HEADING,
    ...lowTreadwearAnswer(),
    lowTreadwearScopeNote(),
    lowTreadwearCountsParagraph(report),
    lowTreadwearQualityNote(report),
    lowTreadwearCountsCaption(report),
    lowTreadwearLinesIntro(report),
    lowTreadwearLinesCaption(report),
    TREADWEAR_GRADE_RULE,
    FIGURE_2_TREADWEAR,
    COURSE_MONITORING_QUOTE,
    CMT_NOTE_QUOTE,
    ROUND_OFF_QUOTE,
    TIRE_REVIEW_LOW_QUOTE,
    ...faqs.flatMap((item) => [item.name, item.text]),
  ].join(" ");
}
