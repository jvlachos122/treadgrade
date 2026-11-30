import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { catalog } from "../src/lib/catalog.js";
import { formatNumber, formatVerified } from "../src/lib/format.js";
import { rowQuality } from "../src/lib/grade-quality.js";
import { TEMPERATURE_GRADES_HREF as TEMPERATURE_ANCHOR } from "../src/lib/temperature-grades.js";
import { MILES_FORMULA } from "../src/lib/treadwear-numbers.js";
import { includeInSitemap, PINNED_STATIC_INDEXABLE_PATHS, STATIC_INDEXABLE_PATHS } from "../src/lib/sitemap.js";
import {
  BANNED_LOW_WORD,
  CMT_NOTE_QUOTE,
  COURSE_MONITORING_QUOTE,
  ECFR_RETRIEVED,
  ECFR_TREADWEAR_URL,
  FIGURE_2_TREADWEAR,
  LOW_LINE_LIMIT,
  LOW_TREADWEAR_EXAMPLE,
  LOW_TREADWEAR_HEADING,
  LOW_TREADWEAR_HREF,
  LOW_TREADWEAR_ID,
  LOW_TREADWEAR_MAX,
  LOW_TREADWEAR_TIGHT,
  ROUND_OFF_QUOTE,
  TEMPERATURE_GRADES_HREF,
  TIRE_REVIEW_LOW_QUOTE,
  TIRE_REVIEW_URL,
  TREADWEAR_GRADE_RULE,
  TREADWEAR_NUMBERS_PATH,
  ecfrRetrievedLabel,
  lowTreadwearAnswer,
  lowTreadwearData,
  lowTreadwearFaqs,
  lowTreadwearQualityNote,
  lowTreadwearReport,
  lowTreadwearText,
  usableTreadwear,
  withLowTreadwearFaqs,
} from "../src/lib/low-treadwear.js";

const EXPECTED_STATIC_PATHS = [
  "/",
  "/about/",
  "/affiliate-disclosure/",
  "/brands/",
  "/compare/",
  "/contact/",
  "/decoder/",
  "/guides/",
  "/guides/dot-code/",
  "/guides/no-utqg-rating/",
  "/guides/rebadged-tires/",
  "/guides/tire-age/",
  "/guides/tire-date-code/",
  "/guides/tire-pressure-and-roadside-kit/",
  "/guides/traction-grades/",
  "/guides/treadwear-numbers/",
  "/guides/treadwear-varies-by-size/",
  "/guides/treadwear-vs-traction/",
  "/guides/utqg-grades/",
  "/lists/highest-treadwear/",
  "/lists/long-treadwear-high-traction/",
  "/methodology/",
  "/methodology/known-errors/",
  "/plants/",
  "/privacy/",
  "/ratings/",
  "/recalls/",
  "/who-makes-it/",
];

function assertNoVerdict(text, where) {
  assert.equal(BANNED_LOW_WORD.test(text) ? text.match(BANNED_LOW_WORD)[0] : "", "", where);
  assert.equal(MILES_FORMULA.test(text) ? text.match(MILES_FORMULA)[0] : "", "", where);
}

function assertAnswerShape(sentences, where) {
  assert.ok(sentences.length >= 1 && sentences.length <= 3, `${where}: ${sentences.length} sentences`);
  for (const sentence of sentences) assert.match(sentence, /[.!?]$/, `${where}: ${sentence}`);
}

function row(wear, trac = "A", temp = "A") {
  const text = wear == null ? null : String(wear);
  const wearN = text != null && /^\d+$/.test(text) ? Number(text) : null;
  return { wear: text, wearN, trac, temp };
}

function line(brand, name, wears, url) {
  return {
    brand,
    line: name,
    url,
    rows: wears.map((wear) => (Array.isArray(wear) ? row(wear[0], wear[1], wear[2]) : row(wear))),
  };
}

function fixtureCatalog(lines) {
  return {
    meta: { verifiedAt: "2024-05-06T07:08:09.000Z", ratings: { source: "https://example.com/ratings" } },
    lines,
  };
}

test("a fixture ranks positive grades, drops treadwear 0 and invalid rows, and breaks ties by name", () => {
  const report = lowTreadwearReport(
    fixtureCatalog([
      line("Alpha", "Zed", [40], "/tires/alpha/zed/"),
      line("Alpha", "Able", [40, 40], "/tires/alpha/able/"),
      line("Beta", "Zero", [0], "/tires/beta/zero/"),
      line("Beta", "Mixed", [0, 60], "/tires/beta/mixed/"),
      line("Gamma", "Bad", [[20, "A", "W"]], "/tires/gamma/bad/"),
      line("Gamma", "Blank", [null], "/tires/gamma/blank/"),
      line("Delta", "High", [800], "/tires/delta/high/"),
      line("Delta", "Edge", [200, 400], "/tires/delta/edge/"),
      line("Delta", "Over", [220], "/tires/delta/over/"),
      line("Echo", "Low", [30], "/tires/echo/low/"),
    ]),
    3,
  );
  assert.equal(report.rowsAtOrBelow200, 6);
  assert.equal(report.linesAtOrBelow200, 5);
  assert.equal(report.rowsAtOrBelow100, 5);
  assert.equal(report.linesAtOrBelow100, 4);
  assert.equal(report.lowest, 30);
  assert.equal(report.zeroRows, 2);
  assert.equal(report.invalidRows, 1);
  assert.equal(report.missingRows, 1);
  assert.equal(report.otherNonPositive, 0);
  assert.equal(report.qualifyingLines, 5);
  assert.equal(report.lineLimit, 3);
  assert.deepEqual(
    report.lines.map((item) => [item.url, item.min, item.atMin, item.span]),
    [
      ["/tires/echo/low/", 30, 1, "30"],
      ["/tires/alpha/able/", 40, 2, "40"],
      ["/tires/alpha/zed/", 40, 1, "40"],
    ],
  );
  assert.equal(report.lines.some((item) => item.url === "/tires/beta/zero/"), false);
  assert.equal(report.lines.some((item) => item.min <= 0), false);
  assert.equal(report.exact.find((item) => item.grade === 40).rows, 3);
  assert.equal(report.exact.find((item) => item.grade === 40).lines, 2);
  assert.equal(report.exact.find((item) => item.grade === 200).rows, 1);
  assert.equal(report.exact.find((item) => item.grade === 200).lines, 1);
  const note = lowTreadwearQualityNote(report);
  assert.match(note, /treadwear 0/);
  assert.match(note, /not ranked/);
  assert.match(note, /invalid/);
  assert.doesNotMatch(note, /\/tires\/beta\/zero\//);
  assertNoVerdict(lowTreadwearText(report), "fixture copy");
  const answers = lowTreadwearAnswer();
  assertAnswerShape(answers, "fixture");
  assert.match(answers.join(" "), /course monitoring tires/);
  assert.match(answers.join(" "), /not miles/);
  const faqs = lowTreadwearFaqs(report);
  assert.equal(faqs.length, 3);
  assert.match(faqs[0].text, /3 usable grade rows at treadwear 40/);
  assert.match(faqs[2].text, /left out/);
  for (const item of faqs) assertNoVerdict(`${item.name} ${item.text}`, item.name);
});

test("an empty pull still explains the grade and ranks nothing", () => {
  const report = lowTreadwearReport(fixtureCatalog([]));
  assert.equal(report.rowsAtOrBelow200, 0);
  assert.equal(report.linesAtOrBelow200, 0);
  assert.equal(report.rowsAtOrBelow100, 0);
  assert.equal(report.linesAtOrBelow100, 0);
  assert.equal(report.qualifyingLines, 0);
  assert.equal(report.lines.length, 0);
  assert.equal(report.lowest, null);
  assert.equal(report.zeroRows, 0);
  assert.equal(report.invalidRows, 0);
  assert.match(lowTreadwearQualityNote(report), /None are left out/);
  assert.match(lowTreadwearText(report), /No tire line in this pull/);
  assertAnswerShape(lowTreadwearAnswer(), "empty");
  assertNoVerdict(lowTreadwearText(report), "empty copy");
  for (const item of report.exact) assert.equal(item.rows, 0);
});

test("the live low-treadwear counts and table order match a recompute of the committed catalog", () => {
  const report = lowTreadwearReport(catalog);
  let rows200 = 0;
  let rows100 = 0;
  const lines200 = new Set();
  const lines100 = new Set();
  let zeroRows = 0;
  let invalidRows = 0;
  let missingRows = 0;
  let otherNonPositive = 0;
  let lowest = null;
  const exact = new Map([
    [LOW_TREADWEAR_EXAMPLE, { rows: 0, lines: new Set() }],
    [LOW_TREADWEAR_TIGHT, { rows: 0, lines: new Set() }],
    [LOW_TREADWEAR_MAX, { rows: 0, lines: new Set() }],
  ]);
  const qualifying = [];
  for (const line of catalog.lines) {
    const usable = [];
    for (const row of line.rows) {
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
    qualifying.push({
      url: line.url,
      brand: line.brand,
      line: line.line,
      min,
      max: Math.max(...usable),
      atMin: usable.filter((value) => value === min).length,
    });
  }
  qualifying.sort((a, b) => a.min - b.min || a.brand.localeCompare(b.brand, "en") || a.line.localeCompare(b.line, "en"));
  assert.equal(report.rowsAtOrBelow200, rows200);
  assert.equal(report.linesAtOrBelow200, lines200.size);
  assert.equal(report.rowsAtOrBelow100, rows100);
  assert.equal(report.linesAtOrBelow100, lines100.size);
  assert.equal(report.lowest, lowest);
  assert.equal(report.zeroRows, zeroRows);
  assert.equal(report.invalidRows, invalidRows);
  assert.equal(report.missingRows, missingRows);
  assert.equal(report.otherNonPositive, otherNonPositive);
  assert.equal(report.qualifyingLines, qualifying.length);
  assert.equal(report.lineLimit, LOW_LINE_LIMIT);
  assert.equal(report.lines.length, Math.min(LOW_LINE_LIMIT, qualifying.length));
  assert.deepEqual(
    report.lines.map((item) => [item.url, item.min, item.atMin, item.max]),
    qualifying.slice(0, LOW_LINE_LIMIT).map((item) => [item.url, item.min, item.atMin, item.max]),
  );
  for (const item of report.lines) {
    assert.equal(item.min > 0, true, item.url);
    assert.equal(catalog.lines.some((line) => line.url === item.url), true, item.url);
    const source = catalog.lines.find((line) => line.url === item.url);
    const usable = source.rows.map((row) => row.wearN).filter((value, index) => usableTreadwear(source.rows[index]));
    assert.equal(item.min, Math.min(...usable), item.url);
  }
  for (const item of report.exact) {
    const expected = exact.get(item.grade);
    assert.equal(item.rows, expected.rows, String(item.grade));
    assert.equal(item.lines, expected.lines.size, String(item.grade));
  }
  assert.ok(report.zeroRows > 0, "this pull has treadwear 0 rows to leave unranked");
  const rankedUrls = new Set(report.lines.map((item) => item.url));
  for (const line of catalog.lines) {
    const usable = line.rows.filter((row) => usableTreadwear(row));
    if (usable.length) continue;
    assert.equal(rankedUrls.has(line.url), false, line.url);
  }
  const note = lowTreadwearQualityNote(report);
  assert.match(note, /treadwear 0/);
  assert.match(note, /not ranked/);
  assert.match(note, new RegExp(formatNumber(report.zeroRows)));
  assert.doesNotMatch(note, /\/tires\//);
  const answers = lowTreadwearAnswer();
  assert.equal(answers.length, 3);
  assertAnswerShape(answers, "live");
  assert.match(answers.join(" "), /course monitoring tires/);
  assert.match(answers.join(" "), /not miles/);
  assert.match(lowTreadwearText(report), new RegExp(formatVerified(catalog.meta.verifiedAt)));
  assert.match(lowTreadwearText(report), new RegExp(formatNumber(report.rowsAtOrBelow200).replace(/,/g, "\\,")));
  assert.match(lowTreadwearText(report), new RegExp(formatNumber(report.linesAtOrBelow100).replace(/,/g, "\\,")));
  assertNoVerdict(lowTreadwearText(report), "live copy");
  const faqs = lowTreadwearFaqs(report);
  const merged = withLowTreadwearFaqs(
    [
      { "@type": "Dataset" },
      { "@type": "Article" },
      {
        "@type": "FAQPage",
        mainEntity: [{ "@type": "Question", name: "Existing question", acceptedAnswer: { "@type": "Answer", text: "Existing answer." } }],
      },
    ],
    report,
  );
  assert.deepEqual(
    merged.map((node) => node["@type"]),
    ["Dataset", "Article", "FAQPage"],
  );
  assert.equal(merged[2].mainEntity.length, 1 + faqs.length);
  assert.equal(merged[2].mainEntity[0].name, "Existing question");
  assert.deepEqual(
    merged[2].mainEntity.slice(1).map((item) => item.acceptedAnswer.text),
    faqs.map((item) => item.text),
  );
  assert.doesNotMatch(merged.map((node) => node["@type"]).join(" "), /Product|Review|AggregateRating/);
  for (const item of faqs) assert.equal(lowTreadwearText(report).includes(item.text), true, item.name);
  const packed = lowTreadwearData(catalog);
  assert.equal(JSON.stringify(packed).includes(catalog.meta.verifiedAt), false);
  assert.equal(packed.lines.length, report.lines.length);
  assert.equal(packed.rows200, report.rowsAtOrBelow200);
  assert.equal(packed.zero, report.zeroRows);

  const lib = readFileSync(new URL("../src/lib/low-treadwear.js", import.meta.url), "utf8");
  const page = readFileSync(new URL("../src/pages/guides/treadwear-numbers.astro", import.meta.url), "utf8");
  const allowed = new Set([0, 1, 2, 3, 4, 20, 25, 40, 80, 100, 120, 150, 160, 200, 2015, 2026, 575, 104, 2493]);
  const counts = [
    report.rowsAtOrBelow200,
    report.linesAtOrBelow200,
    report.rowsAtOrBelow100,
    report.linesAtOrBelow100,
    report.qualifyingLines,
    report.zeroRows,
    report.invalidRows,
    report.lowest,
    ...report.exact.flatMap((item) => [item.rows, item.lines]),
  ];
  for (const count of counts) {
    if (count == null || count < 20 || allowed.has(count)) continue;
    const formatted = formatNumber(count).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.doesNotMatch(lib, new RegExp(`\\b${count}\\b`), `lib hard-codes ${count}`);
    assert.doesNotMatch(page, new RegExp(`\\b${count}\\b`), `page hard-codes ${count}`);
    assert.doesNotMatch(lib, new RegExp(formatted), `lib hard-codes ${formatted}`);
    assert.doesNotMatch(page, new RegExp(formatted), `page hard-codes ${formatted}`);
  }

  console.log(
    `low treadwear rows<=200 ${report.rowsAtOrBelow200}; lines<=200 ${report.linesAtOrBelow200}; rows<=100 ${report.rowsAtOrBelow100}; lines<=100 ${report.linesAtOrBelow100}; lowest ${report.lowest}; table ${report.lines.length} of ${report.qualifyingLines}; zero ${report.zeroRows}; invalid ${report.invalidRows}; missing ${report.missingRows}`,
  );
});

test("regulation and Tire Review quotes stay the retrieved wording", () => {
  assert.match(ECFR_RETRIEVED, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(ecfrRetrievedLabel(), "November 29, 2026");
  assert.equal(ECFR_TREADWEAR_URL, "https://www.ecfr.gov/current/title-49/subtitle-B/chapter-V/part-575/section-575.104");
  assert.match(TREADWEAR_GRADE_RULE, /multiples of 20/);
  assert.match(TREADWEAR_GRADE_RULE, /NHTSA nominal treadwear value/);
  assert.match(FIGURE_2_TREADWEAR, /a tire graded 150 would wear one and one-half \(1 1\/2\) times as well/);
  assert.match(FIGURE_2_TREADWEAR, /a tire graded 100/);
  assert.match(COURSE_MONITORING_QUOTE, /course monitoring tires run in the same convoy/);
  assert.equal(CMT_NOTE_QUOTE, "The ASTM F2493 standard reference test tire is the course monitoring tire (CMT).");
  assert.equal(ROUND_OFF_QUOTE, "Round off the percentage to the nearest lower 20-point increment.");
  assert.equal(
    TIRE_REVIEW_LOW_QUOTE,
    "Under-rating a tire's treadwear is common with ultra-high performance and R-compound tires.",
  );
  assert.equal(TIRE_REVIEW_URL, "https://www.tirereview.com/utqg-ratings-unfurled/");
  assertNoVerdict(
    [TREADWEAR_GRADE_RULE, FIGURE_2_TREADWEAR, COURSE_MONITORING_QUOTE, CMT_NOTE_QUOTE, ROUND_OFF_QUOTE, TIRE_REVIEW_LOW_QUOTE].join(" "),
    "quotes",
  );
  assert.doesNotMatch(TIRE_REVIEW_LOW_QUOTE, /miles/i);
  assert.doesNotMatch([COURSE_MONITORING_QUOTE, TIRE_REVIEW_LOW_QUOTE].join(" "), /autocross|track day/i);
});

test("the low-treadwear section is an anchor on the existing guide, and sitemap membership is unchanged", () => {
  assert.equal(LOW_TREADWEAR_HREF, `${TREADWEAR_NUMBERS_PATH}#${LOW_TREADWEAR_ID}`);
  assert.equal(TREADWEAR_NUMBERS_PATH, "/guides/treadwear-numbers/");
  assert.equal(TEMPERATURE_GRADES_HREF, TEMPERATURE_ANCHOR);
  assert.equal(existsSync("src/pages/guides/treadwear-numbers.astro"), true);
  assert.equal(existsSync("src/pages/guides/low-treadwear.astro"), false);
  assert.equal(existsSync("src/pages/lists/lowest-treadwear.astro"), false);
  const page = readFileSync(new URL("../src/pages/guides/treadwear-numbers.astro", import.meta.url), "utf8");
  assert.match(page, /<h2 id=\{LOW_TREADWEAR_ID\}>\{LOW_TREADWEAR_HEADING\}<\/h2>/);
  assert.match(page, /lowTreadwearAnswer/);
  assert.match(page, /low\.lines\.map/);
  assert.match(page, /withLowTreadwearFaqs/);
  assert.match(page, /FIGURE_2_TREADWEAR/);
  assert.match(page, /COURSE_MONITORING_QUOTE/);
  assert.match(page, /TIRE_REVIEW_LOW_QUOTE/);
  const start = page.indexOf("id={LOW_TREADWEAR_ID}");
  assert.ok(start > 0);
  const end = page.indexOf("<h2", start + 1);
  const section = page.slice(start, end);
  assert.match(section, /\{LOW_TREADWEAR_HEADING\}/);
  for (const token of [
    "HIGHEST_TREADWEAR_PATH",
    "UTQG_GRADES_PATH",
    "TEMPERATURE_GRADES_HREF",
    "TRACTION_GRADES_PATH",
    "TREADWEAR_VS_TRACTION_PATH",
    "RATINGS_PATH",
    "METHODOLOGY_PATH",
    "KNOWN_ERRORS_INVALID_HREF",
    "low-treadwear-data-quality",
  ]) {
    assert.match(section, new RegExp(token), token);
  }
  assertNoVerdict(section, "section source");
  assert.equal(LOW_TREADWEAR_HEADING, "Low treadwear grades (40-200): what they mean");
  assert.deepEqual(STATIC_INDEXABLE_PATHS, EXPECTED_STATIC_PATHS);
  assert.deepEqual(
    PINNED_STATIC_INDEXABLE_PATHS,
    EXPECTED_STATIC_PATHS.filter((path) => path !== "/guides/rebadged-tires/"),
  );
  assert.equal(STATIC_INDEXABLE_PATHS.filter((path) => path === TREADWEAR_NUMBERS_PATH).length, 1);
  assert.equal(STATIC_INDEXABLE_PATHS.some((path) => path.includes("low-treadwear")), false);
  assert.equal(includeInSitemap(TREADWEAR_NUMBERS_PATH, new Set()), true);
  assert.equal(includeInSitemap(`https://treadgrade.com${TREADWEAR_NUMBERS_PATH}`, new Set()), true);
  assert.equal(includeInSitemap("/guides/low-treadwear/", new Set(["/guides/low-treadwear/"])), false);
});
