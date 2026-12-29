import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { plantAnswer } from "../src/lib/answers.js";
import { catalog } from "../src/lib/catalog.js";
import { hubPaths } from "../src/lib/plant-hubs.js";
import {
  BANNED_PLANT_COPY,
  PLANT_DESCRIPTION_LIMIT,
  PLANT_TITLE_PREFIX_PREFERENCE,
  PLANT_TITLE_TOTAL_LIMIT,
  plantAgeCheckHref,
  plantFullTitle,
  plantLeafDescription,
  plantLeafTitle,
  plantTitlePrefixLimit,
  registrantShortName,
} from "../src/lib/plant-page-copy.js";
import { recallSinceYear } from "../src/lib/plant-recall-facts.js";
import { indexablePathSet } from "../src/lib/sitemap.js";
import { site } from "../src/lib/site.js";

const BANNED_DESCRIPTION = /\b(best|recommend(?:ed|s|ing)?|avoid)\b/i;
const DESCRIPTION_MARKER = "NOTANAMEPLACE";

const EXAMPLES = ["05H", "00K", "1HN", "1V6", "045"];

function read(path) {
  return readFileSync(path, "utf8");
}

function nameTokens(value) {
  return new Set(
    String(value || "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean),
  );
}

test("a plant title names the code and promises decoding the full DOT, and stays inside the length caps", () => {
  const limit = plantTitlePrefixLimit();
  assert.ok(limit <= PLANT_TITLE_PREFIX_PREFERENCE);
  assert.equal(limit, Math.min(PLANT_TITLE_PREFIX_PREFERENCE, PLANT_TITLE_TOTAL_LIMIT - ` · ${site.name}`.length));

  const preferred = plantLeafTitle({ code: "05h", city: "Zrenjanin", country: "Serbia", name: "Example Plant" });
  assert.equal(preferred, "DOT 05H: decode the full DOT / tire age");
  assert.equal(plantFullTitle(preferred), `${preferred} · ${site.name}`);
  assert.ok(plantFullTitle(preferred).length <= PLANT_TITLE_TOTAL_LIMIT);
  assert.equal(preferred.includes("Zrenjanin"), false);
  assert.equal(preferred.includes("Serbia"), false);
  assert.equal(preferred.includes("Example Plant"), false);

  assert.equal(plantLeafTitle({ code: "00C", city: "", country: "China" }), "DOT 00C: decode the full DOT / tire age");
  assert.equal(
    plantLeafTitle({ code: "1V8", city: "Sipcot Industrialgummidipoondi Taluk Tiruvallur", country: "India" }),
    "DOT 1V8: decode the full DOT / tire age",
  );

  const bosniaTitle = plantLeafTitle({ code: "0A9", city: "Visoko", country: "Bosnia and Herzegovina" });
  assert.equal(bosniaTitle, "DOT 0A9: decode the full DOT / tire age");
  assert.match(bosniaTitle, /0A9/);
  assert.match(bosniaTitle, /decode the full DOT/i);
  assert.match(bosniaTitle, /tire age/i);
  assert.ok(plantFullTitle(bosniaTitle).length <= PLANT_TITLE_TOTAL_LIMIT);

  const bare = plantLeafTitle({ code: "ZZZ", city: "", country: "" });
  assert.equal(bare, "DOT ZZZ: decode the full DOT / tire age");
});

test("a plant description promises decoding the full DOT and the recall check", () => {
  const year = recallSinceYear(catalog.meta.recalls.source);
  assert.equal(year, Number(String(catalog.meta.recalls.source).match(/POST_(\d{4})/)[1]));
  const sample = plantLeafDescription(
    { code: "QQQ", name: DESCRIPTION_MARKER, city: DESCRIPTION_MARKER, country: DESCRIPTION_MARKER },
    { sinceYear: year },
  );
  assert.equal(sample.includes(DESCRIPTION_MARKER), false);
  assert.match(sample, /decode your full DOT code/i);
  assert.match(sample, /tire age/i);
  assert.match(sample, /recall/i);
  assert.match(sample, /QQQ/);
  assert.equal(BANNED_DESCRIPTION.test(sample) ? sample : "", "");
  assert.ok(sample.length <= PLANT_DESCRIPTION_LIMIT);
  const stripped = sample.replace("QQQ", "").replace(String(year), "");
  assert.doesNotMatch(stripped, /\d/);
  for (const made of ["Kirkland", "Douglas", "Continental"]) {
    assert.equal(sample.toLowerCase().includes(made.toLowerCase()), false, made);
  }
});

test("short names use only the registrant spelling", () => {
  assert.equal(registrantShortName("Michelin North America (Canada), INC.", "New Glasgow"), "Michelin North America");
  assert.equal(registrantShortName("Zhong CE Rubber (Thailand) CO., LTD.", "Pluakdaeng"), "Zhong CE Rubber");
  assert.equal(
    registrantShortName("Bridgestone DE Mexico, S.A.DE C.V./Cuernavaca", "Cuernavaca"),
    "Bridgestone DE Mexico",
  );
  assert.equal(registrantShortName("The Yokohama Rubber Company, LTD.", ""), "Yokohama Rubber");
  assert.equal(registrantShortName("PT. Elangperdana Tyre Industry", "Citeureup Bogor"), "Elangperdana Tyre Industry");
  assert.equal(registrantShortName("General Rubber (Thailand) Co., Ltd.", "A. Pluak Daeng"), "General Rubber");
  for (const made of ["Kirkland", "Douglas", "Continental"]) {
    assert.equal(registrantShortName("General Rubber (Thailand) Co., Ltd.").includes(made), false);
  }
});

test("every plant-code title and description is unique, short, and free of banned words", () => {
  const year = recallSinceYear(catalog.meta.recalls.source);
  const sample = plantLeafDescription(
    { code: "QQQ", name: DESCRIPTION_MARKER, city: DESCRIPTION_MARKER, country: DESCRIPTION_MARKER },
    { sinceYear: year },
  );
  const titles = new Set();
  const descriptions = new Set();
  for (const plant of catalog.plants) {
    const title = plantLeafTitle(plant);
    const full = plantFullTitle(title);
    const description = plantLeafDescription(plant, { sinceYear: year });
    assert.equal(titles.has(title), false, title);
    assert.equal(descriptions.has(description), false, description);
    titles.add(title);
    descriptions.add(description);
    assert.ok(title.length <= plantTitlePrefixLimit(), title);
    assert.ok(title.length <= PLANT_TITLE_PREFIX_PREFERENCE, title);
    assert.ok(full.length <= PLANT_TITLE_TOTAL_LIMIT, full);
    assert.ok(description.length >= 40, description);
    assert.ok(description.length <= 160, description);
    assert.ok(description.length <= PLANT_DESCRIPTION_LIMIT, description);
    assert.equal(description, sample.replaceAll("QQQ", plant.code), plant.code);
    assert.ok(title.includes(plant.code), title);
    assert.match(title, /decode the full DOT/i, title);
    assert.match(title, /tire age/i, title);
    assert.equal(title.includes(plant.name), false, title);
    if (plant.city && /[A-Za-z]{3,}/.test(plant.city)) assert.equal(title.includes(plant.city), false, title);
    if (plant.country && /[A-Za-z]{3,}/.test(plant.country)) assert.equal(title.includes(plant.country), false, title);
    assert.match(description, /decode your full DOT code/i, description);
    assert.match(description, /tire age/i, description);
    assert.match(description, /recall/i, description);
    assert.equal(description.includes(DESCRIPTION_MARKER), false, plant.code);
    assert.equal(BANNED_PLANT_COPY.test(title) ? title : "", "");
    assert.equal(BANNED_DESCRIPTION.test(description) ? description : "", "");
    const stripped = description.replace(plant.code, "").replace(String(year), "");
    assert.doesNotMatch(stripped, /\d/, description);
    const short = registrantShortName(plant.name, plant.city);
    const allowed = nameTokens(`${plant.name} ${plant.city} ${plant.country}`);
    for (const word of nameTokens(short)) assert.equal(allowed.has(word), true, `${plant.code} ${word}`);
  }
  assert.equal(titles.size, catalog.plants.length);
  assert.equal(descriptions.size, catalog.plants.length);
});

test("the searched plant codes promise decoding the full DOT without restating the plant name", () => {
  for (const code of EXAMPLES) {
    const plant = catalog.getPlant(code.toLowerCase());
    assert.equal(plant.code, code);
    const year = recallSinceYear(catalog.meta.recalls.source);
    const title = plantLeafTitle(plant);
    const description = plantLeafDescription(plant, { sinceYear: year });
    assert.equal(title, `DOT ${code}: decode the full DOT / tire age`);
    assert.match(description, new RegExp(`plant ${code}`));
    assert.match(description, /decode your full DOT code/i);
    assert.match(description, /tire age/i);
    assert.match(description, /recall/i);
    assert.equal(description.includes(plant.name), false, description);
    if (plant.city) assert.equal(description.includes(plant.city), false, description);
    if (plant.country) assert.equal(description.includes(plant.country), false, description);
  }
});

test("the age prompt uses the decoder tin parameter and adds no sitemap URL", () => {
  assert.match(read("src/scripts/decoder.js"), /params\.get\("tin"\)/);
  assert.match(read("src/pages/decoder.astro"), /<input name="tin"/);
  assert.equal(plantAgeCheckHref("05H"), "/decoder/?tin=05H");
  assert.equal(plantAgeCheckHref(""), "/decoder/");

  const page = read("src/pages/plants/[code].astro");
  assert.match(page, /<h1>DOT plant code <span class="code">\{plant\.code\}<\/span><\/h1>/);
  assert.match(page, /<Answer sentences=\{answers\} \/>/);
  assert.match(page, /plantAnswer\(plant\)/);
  assert.match(page, /<PlantMiniDecoder code=\{plant\.code\} \/>/);
  assert.ok(page.indexOf("<Answer sentences={answers} />") < page.indexOf("<SourceLine"));
  assert.ok(page.indexOf("<SourceLine") < page.indexOf("<PlantMiniDecoder"));
  assert.match(page, /href=\{ageHref\}/);
  assert.equal(page.includes("/decoder/?"), false);
  assert.doesNotMatch(page, /\bnoindex\b/);

  const paths = indexablePathSet();
  assert.equal(paths.has("/decoder/"), true);
  assert.equal(paths.has(plantAgeCheckHref("05H")), false);
  assert.equal(paths.has("/plants/"), true);
  for (const path of paths) assert.equal(path.includes("?"), false, path);
  const plantUrls = new Set(catalog.plants.map((plant) => plant.url));
  for (const path of paths) {
    if (!path.startsWith("/plants/") || path === "/plants/") continue;
    assert.equal(plantUrls.has(path) || hubPaths.has(path), true, path);
  }
  for (const path of hubPaths) assert.equal(paths.has(path), true, path);
  for (const plant of catalog.plants) assert.equal(paths.has(plant.url), true, plant.url);
  assert.equal([...paths].filter((path) => plantUrls.has(path)).length, plantUrls.size);

  const untouched = {
    "src/pages/plants/index.astro": /title="DOT tire plant codes"/,
    "src/pages/plants/country/[country].astro": /title=\{`Tire plant codes in \$\{place\}`\}/,
    "src/pages/plants/country/index.astro": /title="Plant codes by country"/,
    "src/pages/plants/manufacturer/[group].astro": /title=\{`\$\{group\.linkLabel\} plant codes`\}/,
    "src/pages/plants/manufacturer/index.astro": /title="Plant codes by manufacturer name"/,
    "src/pages/plants/by-maker/index.astro": /title="Registered plant codes by maker and country"/,
  };
  for (const [file, pattern] of Object.entries(untouched)) {
    const source = read(file);
    assert.match(source, pattern, file);
    assert.equal(source.includes("plant-page-copy"), false, file);
    assert.equal(source.includes("age check"), false, file);
  }
});

test("the answer box on a plant page is still the registrant sentences", () => {
  for (const code of EXAMPLES) {
    const plant = catalog.getPlant(code.toLowerCase());
    const sentences = plantAnswer(plant);
    assert.ok(sentences.length >= 1 && sentences.length <= 3, code);
    assert.match(sentences.join(" "), new RegExp(`Plant code ${plant.code} `));
    assert.equal(sentences.join(" ").includes("Check this tire's age"), false);
  }
});
