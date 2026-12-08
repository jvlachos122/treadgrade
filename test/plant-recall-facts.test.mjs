import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { plantAnswer } from "../src/lib/answers.js";
import { catalog } from "../src/lib/catalog.js";
import { plantAgeCheckHref } from "../src/lib/plant-page-copy.js";
import { hubPaths, plantByCode, plantJsonLd, registrantKey } from "../src/lib/plant-hubs.js";
import {
  PLANT_COUNTRY_HEADING,
  PLANT_DECODER_LINK,
  PLANT_DECODER_MIDDLE,
  PLANT_DECODER_TAIL,
  PLANT_LATEST_AFTER,
  PLANT_LATEST_BEFORE,
  PLANT_RECALLS_HREF,
  PLANT_RECALLS_LINK,
  PLANT_RECALLS_LINK_LEAD,
  PLANT_RECALLS_LINK_TAIL,
  PLANT_RECALL_HEADING,
  buildPlantPageFacts,
  countryPlantMates,
  indexRecallPlantTies,
  isPlantOrTinField,
  plantDatasetSources,
  recallSinceYear,
  summarizeManufacturerRecalls,
  tieRecord,
} from "../src/lib/plant-recall-facts.js";
import { recallRows } from "../src/lib/recall-catalog.js";
import { nhtsaCampaignUrl } from "../src/lib/recalls.js";
import { RECALLS_PATH } from "../src/lib/recall-list.js";
import { indexablePathSet } from "../src/lib/sitemap.js";

const BANNED = /\b(best|recommend(?:ed|s|ing)?|avoid)\b/i;

function read(path) {
  return readFileSync(path, "utf8");
}

function authored(text, values) {
  let out = String(text || "");
  for (const value of values) {
    if (value && String(value).length > 3) out = out.split(String(value)).join(" ");
  }
  return out;
}

function inWindow(rows, year) {
  if (!year) return rows.filter((row) => row.campaign && row.reportDate);
  const floor = `${year}-01-01`;
  return rows.filter((row) => row.campaign && row.reportDate && row.reportDate >= floor);
}

function expectedLatest(rows) {
  let latest = null;
  for (const row of rows) {
    if (
      !latest ||
      row.reportDate > latest.reportDate ||
      (row.reportDate === latest.reportDate && row.campaign.localeCompare(latest.campaign) > 0)
    ) {
      latest = row;
    }
  }
  return latest;
}

function filerNamesOf(rows) {
  const names = [];
  const seen = new Set();
  for (const row of rows) {
    if (!row.filer || seen.has(row.filer)) continue;
    seen.add(row.filer);
    names.push(row.filer);
  }
  return names;
}

test("the recall year is read from the file name", () => {
  assert.equal(recallSinceYear("FLAT_RCL_POST_1999.zip"), 1999);
  assert.equal(recallSinceYear("https://example.test/FLAT_RCL_POST_2011.zip"), 2011);
  assert.equal(recallSinceYear(""), null);
  assert.equal(recallSinceYear("https://example.test/recalls.zip"), null);
  const source = catalog.meta.recalls.source;
  const match = String(source).match(/POST_(\d{4})/);
  assert.ok(match, source);
  assert.equal(recallSinceYear(source), Number(match[1]));
});

test("plant and TIN fields are explicit, and brand text is not one", () => {
  assert.equal(isPlantOrTinField("plantCodes"), true);
  assert.equal(isPlantOrTinField("tin_range"), true);
  assert.equal(isPlantOrTinField("dotCode"), true);
  for (const key of ["brand", "line", "filer", "manufacturers", "campaign", "reportDate", "units"]) {
    assert.equal(isPlantOrTinField(key), false, key);
  }
  const prose = [{ campaign: "P1", reportDate: "2020-01-01", tinRange: "See plant code 05H in the notes." }];
  const proseIndex = indexRecallPlantTies(prose);
  assert.equal(proseIndex.carries, true);
  assert.equal(tieRecord(proseIndex, "05H"), "none");
  const empty = [{ campaign: "P1", reportDate: "2020-01-01", plantCodes: [] }];
  assert.equal(indexRecallPlantTies(empty).carries, false);
  assert.equal(tieRecord(indexRecallPlantTies(empty), "05H"), "unrecorded");
});

test("a plant code in the brand or line does not tie a campaign", () => {
  const rows = [
    {
      campaign: "C1",
      reportDate: "2020-01-01",
      filer: "Acme Tire Inc.",
      brand: "05H",
      line: "DOT 05H",
      manufacturers: ["05H"],
      units: 3,
    },
  ];
  const plant = {
    code: "05H",
    name: "Acme Tire, LLC",
    city: "Osaka",
    country: "Japan",
    countryKey: "japan",
    url: "/plants/05h/",
  };
  const matched = rows.filter((row) => registrantKey(row.filer) === registrantKey(plant.name));
  assert.deepEqual(matched.map((row) => row.campaign), ["C1"]);
  assert.notEqual(registrantKey("Acme Tire, LLC"), registrantKey("Acme Rubber"));
  const facts = buildPlantPageFacts(plant, {
    recalls: matched,
    allRows: rows,
    plants: [plant],
    sinceYear: 2010,
  });
  assert.equal(facts.tieKind, "unrecorded");
  assert.equal(facts.named.length, 0);
  assert.equal(facts.campaignCount, 1);
  assert.match(facts.countSentence, /filed by Acme Tire Inc\./);
  assert.doesNotMatch(facts.countSentence, /made by/i);
  assert.match(facts.tieSentence, /do not tie a campaign to plant code 05H/);
  assert.match(facts.tieSentence, /do not record a plant code or a TIN range/);
});

test("structured plant codes and TIN ranges name only that code", () => {
  const plant = {
    code: "05H",
    name: "Acme Tire, LLC",
    city: "Osaka",
    country: "Japan",
    countryKey: "japan",
    url: "/plants/05h/",
  };
  const other = {
    code: "1HN",
    name: "Other Rubber Co",
    city: "Akron",
    country: "United States",
    countryKey: "united-states",
    url: "/plants/1hn/",
  };
  const untouched = {
    code: "ZZZ",
    name: "Other Rubber Co",
    city: "Akron",
    country: "United States",
    countryKey: "united-states",
    url: "/plants/zzz/",
  };
  const rows = [
    {
      campaign: "C1",
      reportDate: "2020-01-01",
      filer: "Acme Tire Inc.",
      brand: "1HN",
      line: "DOT 05H",
      plantCodes: ["05H", "1HN"],
    },
    {
      campaign: "T1",
      reportDate: "2021-03-04",
      filer: "Someone Else",
      brand: "A",
      line: "B",
      tinRanges: "1H4ABCDEF2624-1H4ZZZZZZ2624",
    },
  ];
  const named = buildPlantPageFacts(plant, { recalls: [rows[0]], allRows: rows, plants: [plant, other], sinceYear: 2010 });
  assert.equal(named.tieKind, "named");
  assert.deepEqual(named.named.map((row) => row.campaign), ["C1"]);
  assert.match(named.named[0].label, /05H/);
  assert.equal(named.named[0].href, nhtsaCampaignUrl("C1"));
  assert.match(named.tieSentence, /name plant code 05H/);
  assert.match(named.tieSentence, /does not say that plant built the recalled tires/);
  const also = buildPlantPageFacts(other, { recalls: [], allRows: rows, plants: [plant, other], sinceYear: 2010 });
  assert.equal(also.tieKind, "named");
  assert.equal(also.campaignCount, 0);
  assert.deepEqual(also.named.map((row) => row.campaign), ["C1"]);
  const missed = buildPlantPageFacts(untouched, { recalls: [], allRows: rows, plants: [untouched], sinceYear: 2010 });
  assert.equal(missed.tieKind, "none");
  assert.equal(missed.named.length, 0);
  assert.match(missed.tieSentence, /do not tie a campaign to plant code ZZZ/);
  const tinPlant = {
    code: "1H4",
    name: "Nope Tire",
    city: "X",
    country: "Japan",
    countryKey: "japan",
    url: "/plants/1h4/",
  };
  const tin = buildPlantPageFacts(tinPlant, { recalls: [], allRows: rows, plants: [tinPlant], sinceYear: 2010 });
  assert.equal(tin.tieKind, "named");
  assert.deepEqual(tin.named.map((row) => row.campaign), ["T1"]);
  assert.match(tin.named[0].label, /1H4ABCDEF2624/);
});

test("the campaign count is unique campaigns on or after the file year", () => {
  const early = [{ campaign: "OLD", reportDate: "2009-12-31", filer: "Acme Tire Inc.", brand: "A", line: "B" }];
  const earlyFacts = summarizeManufacturerRecalls(early, 2010);
  assert.equal(earlyFacts.campaignCount, 0);
  assert.match(earlyFacts.countSentence, /no tire campaign filed by this registrant since 2010/);
  assert.match(earlyFacts.excludedSentence, /dated before 2010/);
  const mixed = [...early, { campaign: "NEW", reportDate: "2010-01-01", filer: "Acme Tire Inc.", brand: "A", line: "B" }];
  const mixedFacts = summarizeManufacturerRecalls(mixed, 2010);
  assert.equal(mixedFacts.campaignCount, 1);
  assert.equal(mixedFacts.latest.campaign, "NEW");
  assert.match(mixedFacts.countSentence, /1 tire campaign filed by Acme Tire Inc\. since 2010/);
  const duplicate = [
    { campaign: "C1", reportDate: "2020-05-01", filer: "Acme Tire Inc.", brand: "A", line: "One" },
    { campaign: "C1", reportDate: "2020-05-01", filer: "Acme Tire Inc.", brand: "A", line: "Two" },
  ];
  assert.equal(summarizeManufacturerRecalls(duplicate, 2010).campaignCount, 1);
  const tied = [
    { campaign: "A1", reportDate: "2020-05-01", filer: "Acme Tire Inc.", brand: "A", line: "One" },
    { campaign: "B1", reportDate: "2020-05-01", filer: "Acme Tire Inc.", brand: "A", line: "Two" },
  ];
  assert.equal(summarizeManufacturerRecalls(tied, 2010).latest.campaign, "B1");
  const open = summarizeManufacturerRecalls(duplicate, null);
  assert.equal(open.campaignCount, 1);
  assert.equal(open.statedYear, null);
  assert.doesNotMatch(open.countSentence, /since/);
});

test("country links use the registrant match and stay on plant pages", () => {
  const plants = [
    { code: "AAA", name: "Acme Tire, LLC", country: "Japan", countryKey: "japan", city: "Osaka", url: "/plants/aaa/" },
    { code: "BBB", name: "Acme Tire Inc.", country: "Japan", countryKey: "japan", city: "Tokyo", url: "/plants/bbb/" },
    { code: "CCC", name: "Acme Rubber", country: "Japan", countryKey: "japan", city: "Kyoto", url: "/plants/ccc/" },
    { code: "DDD", name: "Acme Tire Inc.", country: "United States", countryKey: "united-states", city: "Akron", url: "/plants/ddd/" },
    { code: "EEE", name: "Acme Tire Inc.", country: "Japan", countryKey: "japan", city: "Nagoya", url: "/not-a-plant/" },
  ];
  assert.equal(registrantKey(plants[0].name), registrantKey(plants[1].name));
  assert.notEqual(registrantKey(plants[0].name), registrantKey(plants[2].name));
  const mates = countryPlantMates(plants[0], plants);
  assert.deepEqual(mates.map((item) => item.code), ["BBB"]);
  assert.equal(mates[0].url, "/plants/bbb/");
  const none = countryPlantMates({ ...plants[0], country: "", countryKey: "" }, plants);
  assert.deepEqual(none, []);
});

test("committed plant pages use the same manufacturer match and do not invent a plant link", () => {
  const year = recallSinceYear(catalog.meta.recalls.source);
  const tieIndex = indexRecallPlantTies(recallRows);
  const carries = tieIndex.carries;
  const staticCopy = [
    PLANT_RECALL_HEADING,
    PLANT_COUNTRY_HEADING,
    PLANT_RECALLS_LINK_LEAD,
    PLANT_RECALLS_LINK,
    PLANT_RECALLS_LINK_TAIL,
    PLANT_DECODER_LINK,
    PLANT_DECODER_MIDDLE,
    PLANT_DECODER_TAIL,
    PLANT_LATEST_BEFORE,
    PLANT_LATEST_AFTER,
  ].join(" ");
  assert.equal(PLANT_COUNTRY_HEADING, "Other plant codes registered to this manufacturer in this country");
  assert.equal(PLANT_LATEST_AFTER, ", reported ");
  assert.equal(BANNED.test(staticCopy) ? staticCopy : "", "");
  const urls = new Set(catalog.plants.map((plant) => plant.url));
  for (const plant of catalog.plants) {
    const recalls = plantByCode.get(plant.code).recalls;
    const facts = buildPlantPageFacts(plant, {
      recalls,
      allRows: recallRows,
      plants: catalog.plants,
      sinceYear: year,
    });
    const windowRows = inWindow(recalls, year);
    assert.equal(facts.campaignCount, new Set(windowRows.map((row) => row.campaign)).size, plant.code);
    assert.deepEqual(facts.filerNames, filerNamesOf(windowRows), plant.code);
    if (year) assert.match(facts.countSentence, new RegExp(`since ${year}`), plant.code);
    if (facts.campaignCount) {
      const latest = expectedLatest(windowRows);
      assert.equal(facts.latest.campaign, latest.campaign, plant.code);
      assert.equal(facts.latest.reportDate, latest.reportDate, plant.code);
      assert.equal(facts.latest.href, nhtsaCampaignUrl(latest.campaign), plant.code);
      assert.match(facts.countSentence, /filed by /, plant.code);
      assert.doesNotMatch(facts.countSentence, /made by/i, plant.code);
    } else {
      assert.equal(facts.latest, null, plant.code);
      assert.match(facts.countSentence, /no tire campaign filed by this registrant/, plant.code);
    }
    const record = tieRecord(tieIndex, plant.code);
    if (!carries) {
      assert.equal(facts.tieKind, "unrecorded", plant.code);
      assert.equal(facts.named.length, 0, plant.code);
      assert.match(facts.tieSentence, new RegExp(`do not tie a campaign to plant code ${plant.code}`), plant.code);
      assert.match(facts.tieSentence, /do not record a plant code or a TIN range/, plant.code);
    } else if (record === "none" || record === "unrecorded") {
      assert.equal(facts.named.length, 0, plant.code);
    } else {
      assert.equal(facts.tieKind, "named", plant.code);
      assert.deepEqual(
        facts.named.map((row) => [row.campaign, row.reportDate, row.label]),
        record,
        plant.code,
      );
    }
    const expectedMates = catalog.plants
      .filter(
        (other) =>
          other.code !== plant.code &&
          other.countryKey &&
          other.countryKey === plant.countryKey &&
          registrantKey(other.name) &&
          registrantKey(other.name) === registrantKey(plant.name) &&
          other.url === `/plants/${other.code.toLowerCase()}/`,
      )
      .map((other) => other.code)
      .sort((a, b) => a.localeCompare(b));
    assert.deepEqual(
      facts.countryMates.map((item) => item.code),
      expectedMates,
      plant.code,
    );
    for (const mate of facts.countryMates) {
      assert.equal(urls.has(mate.url), true, mate.url);
      assert.equal(mate.url, `/plants/${mate.code.toLowerCase()}/`, mate.code);
      assert.equal(registrantKey(catalog.getPlant(mate.code.toLowerCase()).name), registrantKey(plant.name));
      assert.equal(mate.code === plant.code, false);
    }
    const values = [plant.name, plant.city, plant.country, ...facts.filerNames, ...facts.countryMates.map((item) => item.city)];
    for (const text of [facts.countSentence, facts.tieSentence, facts.countrySentence, facts.excludedSentence, facts.tieCaption]) {
      const plain = authored(text, values);
      assert.equal(BANNED.test(plain) ? plain : "", "", plant.code);
    }
  }
});

test("plant pages keep the same URLs, robots, and recall and decoder links", () => {
  assert.equal(PLANT_RECALLS_HREF, RECALLS_PATH);
  const paths = indexablePathSet();
  assert.equal(paths.has(PLANT_RECALLS_HREF), true);
  assert.equal(paths.has("/decoder/"), true);
  assert.equal(paths.has(plantAgeCheckHref("05H")), false);
  const plantUrls = new Set(catalog.plants.map((plant) => plant.url));
  for (const path of paths) {
    if (!path.startsWith("/plants/") || path === "/plants/") continue;
    assert.equal(plantUrls.has(path) || hubPaths.has(path), true, path);
  }
  assert.equal([...paths].filter((path) => plantUrls.has(path)).length, plantUrls.size);
  for (const plant of catalog.plants) assert.equal(paths.has(plant.url), true, plant.url);

  const page = read("src/pages/plants/[code].astro");
  assert.match(page, /\{PLANT_COUNTRY_HEADING\}/);
  assert.match(page, /\{PLANT_RECALL_HEADING\}/);
  assert.match(page, /href=\{PLANT_RECALLS_HREF\}/);
  assert.match(page, /href=\{ageHref\}/);
  assert.equal(page.includes("/decoder/?"), false);
  assert.equal((page.match(/<h1\b/g) || []).length, 1);
  assert.equal((page.match(/<Answer\b/g) || []).length, 1);
  assert.doesNotMatch(page, /noindex|rel="canonical"|name="robots"/);
  assert.doesNotMatch(page, /\bretread\b/i);
  assert.match(read("public/robots.txt"), /Allow: \//);
  assert.equal(BANNED.test(page) ? page : "", "");

  const withRecalls = catalog.plants.find((plant) => plantByCode.get(plant.code).recalls.length > 0);
  const without = catalog.plants.find((plant) => plantByCode.get(plant.code).recalls.length === 0);
  assert.ok(withRecalls && without);
  for (const plant of [withRecalls, without]) {
    const nodes = plantDatasetSources(plantJsonLd(plant, plantByCode.get(plant.code)), catalog.meta.recalls.source);
    const types = nodes.map((node) => node["@type"]);
    assert.deepEqual(types, ["Dataset", "FAQPage", "Article"]);
    assert.equal(types.includes("Product"), false);
    const dataset = nodes.find((node) => node["@type"] === "Dataset");
    const based = Array.isArray(dataset.isBasedOn) ? dataset.isBasedOn : [dataset.isBasedOn];
    assert.equal(based.filter((url) => url === catalog.meta.recalls.source).length, 1);
    assert.equal(based.filter((url) => url === catalog.meta.plants.source).length, 1);
    const answers = plantAnswer(plant);
    assert.ok(answers.length >= 1 && answers.length <= 3);
  }
});
