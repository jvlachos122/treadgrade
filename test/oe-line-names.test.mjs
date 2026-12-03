import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { catalog, ratingRows } from "../src/lib/catalog.js";
import { cleanSpace } from "../src/lib/format.js";
import { brandKey, nameKey } from "../src/lib/normalize.js";
import {
  BANNED_OE_WORD,
  OE_DEFINITION_QUOTE,
  OE_DEFINITION_SENTENCE,
  OE_EMPTY_LINE,
  OE_LINE_NAMES_HEADING,
  OE_LINE_NAMES_HREF,
  OE_LINE_NAMES_ID,
  OE_STATUTE_LEAD,
  OE_STATUTE_RETRIEVED,
  OE_STATUTE_URL,
  oeBrandNote,
  oeCaveatSentence,
  oeCountsSentence,
  oeLineNamesCopy,
  oeLineNamesReport,
  oeStatuteRetrievedLabel,
  oeStatuteSourceAfter,
} from "../src/lib/oe-variants.js";
import { REBADGED_TIRES_PATH } from "../src/lib/rebadged-tires.js";
import { SIZE_VARIANCE_PATH } from "../src/lib/size-variance.js";
import { PINNED_STATIC_INDEXABLE_PATHS, STATIC_INDEXABLE_PATHS, indexablePathSet } from "../src/lib/sitemap.js";

function row(id, wear, trac = "A", temp = "A") {
  return { id, wear: String(wear), wearN: Number(wear), trac, temp, size: String(id) };
}

function raw(id, brand, tireline, wear = "400", trac = "A", temp = "A") {
  return { id, brand, tireline, wear, trac, temp };
}

function line(brand, brandSlug, name, url, rows, sourceIds = rows.map((item) => item.id)) {
  return { brand, brandSlug, line: name, url, rows, sourceIds };
}

function fixture(lines, ratings, verifiedAt = "2024-05-06T07:08:09.000Z") {
  return oeLineNamesReport(
    {
      meta: { verifiedAt, ratings: { source: "https://example.com/ratings" } },
      brands: [...new Map(lines.map((item) => [item.brandSlug, { slug: item.brandSlug, url: `/brands/${item.brandSlug}/` }])).values()],
      lines,
    },
    ratings,
  );
}

function assertNoBanned(text, where) {
  assert.equal(BANNED_OE_WORD.test(text) ? text.match(BANNED_OE_WORD)[0] : "", "", where);
}

test("only a line name that contains the exact characters (OE) is counted", () => {
  const shared = "/tires/hankook/ventus-s1-noble2-oe/";
  const report = fixture(
    [
      line("Hankook", "hankook", "Dynapro HP2 (OE)", "/tires/hankook/dynapro-hp2-oe/", [
        row(1, 400, "A", "A"),
        row(2, 500, "B", "B"),
      ]),
      line("Hankook", "hankook", "veNtus S1 noble2 (OE)", shared, [row(10, 320, "A", "AA"), row(11, 700, "A", "A")]),
      line("Example", "example", "Plain", "/tires/example/plain/", [row(3, 300)]),
      line("Other", "other", "Foo (OE) bar", "/tires/other/foo-oe-bar/", [row(8, 220, "AA", "C")]),
    ],
    [
      raw(1, "Hankook", "Dynapro HP2 (OE)", "400", "A", "A"),
      raw(2, "HANKOOK", "DYNAPRO HP2 (OE)", "500", "B", "B"),
      raw(10, "Hankook", "veNtus S1 noble2 (OE)", "320", "A", "AA"),
      raw(11, "Hankook", "veNtus S1 noble2(OE)", "700", "A", "A"),
      raw(3, "Example", "Plain", "300"),
      raw(4, "Example", "Plain (oe)", "300"),
      raw(5, "Example", "Plain OE", "300"),
      raw(6, "Hankook", "Optimo K715 (OE Design 175/65R14)", "300"),
      raw(7, "Hankook", "Turanza (OE & Trade)", "300"),
      raw(8, "Other", "Foo (OE) bar", "220", "AA", "C"),
    ],
  );

  assert.equal(report.lineCount, 4);
  assert.equal(report.rowCount, 5);
  assert.deepEqual(
    report.lines.map((item) => [item.brand, item.line, item.rowCount, item.wearLabel, item.tractionLabel, item.temperatureLabel, item.url]),
    [
      ["Hankook", "Dynapro HP2 (OE)", 2, "400–500", "A and B", "A and B", "/tires/hankook/dynapro-hp2-oe/"],
      ["Hankook", "veNtus S1 noble2 (OE)", 1, "320", "A", "AA", shared],
      ["Hankook", "veNtus S1 noble2(OE)", 1, "700", "A", "A", shared],
      ["Other", "Foo (OE) bar", 1, "220", "AA", "C", "/tires/other/foo-oe-bar/"],
    ],
  );
  assert.equal(report.shared.names, 2);
  assert.equal(report.shared.pages, 1);
  assert.equal(report.lines.some((item) => item.line.includes("(oe)")), false);
  assert.equal(report.lines.some((item) => item.line.includes("Design")), false);
  assert.equal(report.lines.some((item) => item.line.includes("Trade")), false);
  const note = oeBrandNote(report, "hankook");
  assert.equal(note.lines, 3);
  assert.equal(note.rows, 4);
  assert.equal(oeBrandNote(report, "example"), null);
  const copy = oeLineNamesCopy(report).join(" ");
  assertNoBanned(copy, "fixture");
  assert.match(copy, /does not name a vehicle/);
  assert.match(copy, /exact characters \(OE\)/);
});

test("an empty pull still defines OE and lists no lines", () => {
  const report = fixture([], []);
  assert.equal(report.lineCount, 0);
  assert.equal(report.rowCount, 0);
  assert.equal(report.brandCount, 0);
  assert.equal(report.lines.length, 0);
  assert.match(oeCountsSentence(report), /no tire line whose line name contains the literal text \(OE\)/);
  assert.match(oeLineNamesCopy(report).join(" "), new RegExp(OE_EMPTY_LINE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.equal(oeBrandNote(report, "hankook"), null);
  assertNoBanned(oeLineNamesCopy(report).join("\n"), "empty");
});

test("the definition is one sentence and the statute quote is the published clause", () => {
  assert.match(OE_DEFINITION_SENTENCE, /^[^.!?]+[.]$/);
  assert.match(OE_DEFINITION_SENTENCE, /original equipment/);
  assert.match(OE_DEFINITION_QUOTE, /motor vehicle equipment \(including a tire\)/);
  assert.match(OE_DEFINITION_QUOTE, /at the time of delivery to the first purchaser/);
  assert.match(OE_STATUTE_LEAD, /30102\(b\)\(1\)\(C\)/);
  assert.match(OE_STATUTE_LEAD, /30117\(b\)/);
  assert.match(OE_STATUTE_LEAD, /30166\(f\)/);
  assert.equal(OE_STATUTE_URL.startsWith("https://www.govinfo.gov/"), true);
  assert.match(oeStatuteRetrievedLabel(), /2026/);
  assert.match(oeStatuteSourceAfter(), new RegExp(OE_STATUTE_RETRIEVED.slice(0, 4)));
  assert.match(oeCaveatSentence(), /does not name a vehicle/);
  assertNoBanned([OE_DEFINITION_SENTENCE, OE_DEFINITION_QUOTE, OE_STATUTE_LEAD, oeStatuteSourceAfter()].join(" "), "statute");
});

test("the committed file's (OE) lines are recomputed, and the section does not add a URL", () => {
  const report = oeLineNamesReport(catalog, ratingRows);
  const kept = new Set();
  for (const line of catalog.lines) {
    for (const row of line.rows) kept.add(row.id);
  }
  const groups = new Map();
  for (const raw of ratingRows) {
    const tireline = cleanSpace(raw.tireline);
    if (!String(tireline).includes("(OE)")) continue;
    const key = `${brandKey(raw.brand)}\n${nameKey(tireline)}`;
    if (!groups.has(key)) groups.set(key, 0);
    if (kept.has(Number(raw.id))) groups.set(key, groups.get(key) + 1);
  }
  assert.equal(report.lineCount, groups.size);
  assert.equal(report.lines.length, groups.size);
  assert.equal(
    report.rowCount,
    [...groups.values()].reduce((sum, count) => sum + count, 0),
  );
  assert.ok(report.lineCount > 0);
  assert.equal(report.brandCount, report.brands.length);

  const paths = indexablePathSet();
  for (const line of report.lines) {
    assert.equal(line.line.includes("(OE)"), true, line.line);
    assert.equal(paths.has(line.url), true, line.url);
    assert.equal(paths.has(line.brandUrl), true, line.brandUrl);
    assert.equal(Number.isInteger(line.rowCount), true);
  }
  const ordered = [...report.lines].sort(
    (a, b) => a.brand.localeCompare(b.brand, "en") || a.line.localeCompare(b.line, "en") || a.url.localeCompare(b.url),
  );
  assert.deepEqual(
    report.lines.map((line) => line.url + line.line),
    ordered.map((line) => line.url + line.line),
  );

  for (const raw of ratingRows) {
    const tireline = String(raw.tireline ?? "");
    if (tireline.includes("(OE)") || !/\(oe\)/i.test(tireline)) continue;
    assert.equal(
      report.lines.some((line) => nameKey(line.line) === nameKey(tireline) && brandKey(line.brand) === brandKey(raw.brand)),
      false,
      tireline,
    );
  }

  for (const brand of catalog.brands) {
    const note = oeBrandNote(report, brand.slug);
    const lines = report.lines.filter((line) => line.brandSlug === brand.slug);
    if (!lines.length) assert.equal(note, null, brand.slug);
    else {
      assert.equal(note.lines, lines.length, brand.slug);
      assert.equal(note.rows, lines.reduce((sum, line) => sum + line.rowCount, 0), brand.slug);
    }
  }
  if (report.brands.length) {
    const top = report.brands[0];
    assert.ok(top.lines >= report.brands.at(-1).lines);
    assert.equal(oeBrandNote(report, top.slug).lines, top.lines);
  }

  const copy = oeLineNamesCopy(report).join("\n");
  assertNoBanned(copy, "live copy");
  assert.match(copy, /NHTSA UTQG file verified/);
  assert.match(copy, /literal text \(OE\)/);
  for (const part of copy.split(/(?<=[.!?])\s+/)) {
    if (part.trim()) assert.doesNotMatch(part, /\bthe best\b/i);
  }

  const guide = readFileSync(new URL("../src/pages/guides/treadwear-varies-by-size.astro", import.meta.url), "utf8");
  const brandPage = readFileSync(new URL("../src/pages/brands/[brand].astro", import.meta.url), "utf8");
  assert.equal(OE_LINE_NAMES_HREF, `${SIZE_VARIANCE_PATH}#${OE_LINE_NAMES_ID}`);
  assert.match(guide, new RegExp(`id=\\{${"OE_LINE_NAMES_ID"}\\}`));
  assert.match(guide, /OE_DEFINITION_SENTENCE/);
  assert.match(guide, /oeTableCaption/);
  assert.equal((guide.match(/<Answer\b/g) || []).length, 1);
  assert.match(guide, /title="Why treadwear can differ by size"/);
  assert.doesNotMatch(guide, /noindex|rel="canonical"/);
  assert.match(brandPage, /oeBrand \?/);
  assert.match(brandPage, /OE_LINE_NAMES_HREF/);
  assert.doesNotMatch(brandPage, /noindex|rel="canonical"/);
  assertNoBanned(guide.slice(guide.indexOf("OE_LINE_NAMES_ID")), "guide section source");
  assertNoBanned(brandPage.slice(brandPage.indexOf("oeBrand")), "brand link source");

  const added = STATIC_INDEXABLE_PATHS.filter((path) => !PINNED_STATIC_INDEXABLE_PATHS.includes(path));
  const removed = PINNED_STATIC_INDEXABLE_PATHS.filter((path) => !STATIC_INDEXABLE_PATHS.includes(path));
  assert.deepEqual(added, [REBADGED_TIRES_PATH]);
  assert.deepEqual(removed, []);
  assert.equal(paths.has(SIZE_VARIANCE_PATH), true);
  assert.equal([...paths].some((path) => path.includes(OE_LINE_NAMES_ID)), false);
  assert.equal(STATIC_INDEXABLE_PATHS.filter((path) => path === SIZE_VARIANCE_PATH).length, 1);
});
