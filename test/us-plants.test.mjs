import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { catalog } from "../src/lib/catalog.js";
import { formatNumber } from "../src/lib/format.js";
import { indexablePathSet, PINNED_STATIC_INDEXABLE_PATHS, STATIC_INDEXABLE_PATHS } from "../src/lib/sitemap.js";
import { REBADGED_TIRES_PATH } from "../src/lib/rebadged-tires.js";
import {
  loadUsPlantEntries,
  retreadNote,
  usPlantCaptions,
  usPlantModel,
  usPlantNotes,
  usPlantSection,
  verificationMatches,
} from "../src/lib/us-plants.js";

const BANNED = /\b(best|recommend(?:ed|s|ing)?)\b/i;

function unitedStatesPlants() {
  return catalog.plants.filter((plant) => plant.countryKey === "united-states");
}

test("US plant counts and the verified split come from the committed files", () => {
  const us = unitedStatesPlants();
  const entries = loadUsPlantEntries();
  const section = usPlantModel();
  const active = us.filter((plant) => plant.status === "Active").length;
  assert.equal(section.usCount, us.length);
  assert.equal(section.activeCount, active);
  assert.equal(section.verified.length + section.unverified.length, us.length);
  assert.equal(section.verifiedCount, section.verified.length);
  assert.equal(section.unverifiedCount, section.unverified.length);

  const verifiedCodes = new Set(section.verified.map((row) => row.code));
  const unverifiedCodes = new Set(section.unverified.map((row) => row.code));
  assert.equal(verifiedCodes.size, section.verified.length);
  assert.equal(unverifiedCodes.size, section.unverified.length);
  for (const code of verifiedCodes) assert.equal(unverifiedCodes.has(code), false, code);

  const matched = entries.filter((entry) => {
    const plant = catalog.getPlant(entry.code.toLowerCase());
    return plant && verificationMatches(plant, entry);
  });
  assert.deepEqual(
    section.verified.map((row) => row.code),
    matched.map((entry) => entry.code).sort((a, b) => a.localeCompare(b)),
  );
  for (const row of section.verified) {
    const entry = entries.find((item) => item.code === row.code);
    assert.ok(entry, row.code);
    assert.equal(row.sourceUrl, entry.source);
    assert.match(row.sourceUrl, /^https:\/\//);
    assert.equal(row.sourceLabel, entry.sourceLabel);
    assert.equal(catalog.getPlant(row.code.toLowerCase()).url, row.url);
    assert.equal(row.note, retreadNote(row.name));
    assert.equal(BANNED.test(row.sourceLabel), false, row.sourceLabel);
  }
  for (const row of section.unverified) {
    assert.equal(row.sourceUrl, "");
    assert.equal(row.note, retreadNote(row.name));
    const plant = catalog.getPlant(row.code.toLowerCase());
    if (plant?.url) assert.equal(row.url, plant.url);
  }

  for (const plant of us) {
    if (/phillips petroleum|gates rubber|armstrong rubber/i.test(plant.name)) {
      assert.equal(verifiedCodes.has(plant.code), false, plant.code);
    }
    if (RETREADISH(plant.name)) assert.equal(retreadNote(plant.name).length > 0, true, plant.code);
  }
  const namedRetread = section.unverified.filter((row) => row.note);
  assert.ok(namedRetread.length > 0);
  for (const row of [...section.verified, ...section.unverified]) {
    if (row.note) assert.equal(verifiedCodes.has(row.code) && unverifiedCodes.has(row.code), false);
  }
});

function RETREADISH(name) {
  return /\bre-?tread(?:s|ing|er|ers)?\b/i.test(name);
}

test("a citation applies only when the company token, city, and state still match", () => {
  const entry = {
    code: "ZZZ",
    city: "Akron",
    state: "Ohio",
    nameIncludes: "Example",
    source: "https://example.com/plants",
    sourceLabel: "Example plant page",
    checked: "2026-12-01",
  };
  const base = {
    code: "ZZZ",
    countryKey: "united-states",
    city: "Akron",
    state: "OH",
    name: "Example Tire Company",
    status: "Active",
    oldCode: "ZZ",
    url: "/plants/zzz/",
  };
  assert.equal(verificationMatches(base, entry), true);
  assert.equal(verificationMatches({ ...base, city: "Canton" }, entry), false);
  assert.equal(verificationMatches({ ...base, state: "Indiana" }, entry), false);
  assert.equal(verificationMatches({ ...base, name: "Other Tire Company" }, entry), false);
  assert.equal(verificationMatches({ ...base, countryKey: "canada" }, entry), false);
  assert.equal(verificationMatches({ ...base, code: "YYY" }, entry), false);

  const missed = usPlantSection([{ ...base, city: "Canton", url: "" }], [entry]);
  assert.equal(missed.verified.length, 0);
  assert.equal(missed.unverified.length, 1);
  assert.equal(missed.unverified[0].url, "");
  assert.equal(missed.unverified[0].sourceUrl, "");

  const hit = usPlantSection([base, { ...base, code: "YYZ", name: "Example Retread Shop", url: "/plants/yyz/" }], [entry]);
  assert.equal(hit.verified.length, 1);
  assert.equal(hit.verified[0].code, "ZZZ");
  assert.equal(hit.verified[0].sourceUrl, entry.source);
  assert.equal(hit.unverified.length, 1);
  assert.equal(hit.unverified[0].note, "vPIC name indicates retreading.");
  assert.equal(hit.verified[0].note, "");
  assert.equal(retreadNote("Bandag, Incorporated"), "");
  assert.equal(retreadNote("Hurtublse Netread"), "");
});

test("the US answer is three sentences with the computed counts and no banned words", () => {
  const section = usPlantModel();
  const notes = usPlantNotes(section, catalog.meta.verifiedAt);
  const captions = usPlantCaptions(section, catalog.meta.verifiedAt);
  assert.ok(section.sentences.length >= 1 && section.sentences.length <= 3);
  for (const sentence of section.sentences) {
    assert.match(sentence, /\.$/);
    assert.equal(BANNED.test(sentence), false, sentence);
  }
  assert.match(section.sentences[0], new RegExp(formatNumber(section.usCount)));
  assert.match(section.sentences[1], new RegExp(formatNumber(section.activeCount)));
  assert.match(section.sentences[1], /Active/);
  const copy = [notes.source, notes.filter, notes.scope, notes.retread, notes.unverifiedLabel, captions.verified, captions.unverified].join("\n");
  assert.equal(BANNED.test(copy), false);
  assert.match(notes.source, /last updated [A-Z][a-z]+ \d{1,2}, \d{4} \(UTC\)/);
  assert.match(notes.unverifiedLabel, /not verified by TreadGrade/);
  assert.match(captions.verified, /<caption>|US tire plant codes/);
  assert.match(captions.unverified, /not verified/);
});

test("the US section is an anchor on the plants hub and sitemap membership is unchanged", () => {
  const page = readFileSync("src/pages/plants/index.astro", "utf8");
  const start = page.indexOf('id="us-tire-plant-codes"');
  const end = page.indexOf("data-filter-q");
  assert.ok(start > 0 && end > start);
  const section = page.slice(start, end);
  assert.match(section, /US tire plant codes/);
  assert.match(section, /Verified current/);
  assert.match(section, /Historic or unverified \(as listed by NHTSA vPIC\)/);
  assert.match(section, /unverified/);
  assert.match(section, /href="\/decoder\/"/);
  assert.match(section, /href="\/guides\/dot-code\/"/);
  assert.match(section, /href="\/plants\/country\/united-states\/"/);
  assert.match(section, /href="#country-united-states"/);
  assert.equal(BANNED.test(section), false);
  assert.equal((page.match(/<h1\b/g) || []).length, 1);
  assert.doesNotMatch(page, /noindex/);
  assert.equal(page.includes('title="DOT tire plant codes"'), true);

  const added = STATIC_INDEXABLE_PATHS.filter((path) => !PINNED_STATIC_INDEXABLE_PATHS.includes(path));
  const removed = PINNED_STATIC_INDEXABLE_PATHS.filter((path) => !STATIC_INDEXABLE_PATHS.includes(path));
  assert.deepEqual(added, [REBADGED_TIRES_PATH]);
  assert.deepEqual(removed, []);
  const live = indexablePathSet();
  assert.equal(live.has("/plants/"), true);
  assert.equal([...live].some((path) => path.includes("us-tire")), false);
  assert.equal(STATIC_INDEXABLE_PATHS.filter((path) => path.startsWith("/plants")).join(","), "/plants/");
});
