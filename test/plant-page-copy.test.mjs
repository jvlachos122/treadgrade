import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { plantAnswer } from "../src/lib/answers.js";
import { catalog } from "../src/lib/catalog.js";
import { formatNumber } from "../src/lib/format.js";
import { hubPaths, plantByCode } from "../src/lib/plant-hubs.js";
import {
  BANNED_PLANT_COPY,
  PLANT_AGE_ACTION,
  PLANT_DESCRIPTION_LIMIT,
  PLANT_TITLE_PREFIX_PREFERENCE,
  PLANT_TITLE_TOTAL_LIMIT,
  plantAgeCheckHref,
  plantFullTitle,
  plantLeafDescription,
  plantLeafTitle,
  plantRecallFragment,
  plantTitlePrefixLimit,
  registrantShortName,
} from "../src/lib/plant-page-copy.js";
import { indexablePathSet } from "../src/lib/sitemap.js";
import { site } from "../src/lib/site.js";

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

test("a plant title names the code and the place, and stays inside the length caps", () => {
  const limit = plantTitlePrefixLimit();
  assert.ok(limit <= PLANT_TITLE_PREFIX_PREFERENCE);
  assert.equal(limit, Math.min(PLANT_TITLE_PREFIX_PREFERENCE, PLANT_TITLE_TOTAL_LIMIT - ` · ${site.name}`.length));

  const preferred = plantLeafTitle({ code: "05h", city: "Zrenjanin", country: "Serbia" });
  assert.equal(preferred, "DOT 05H tire plant: Zrenjanin, Serbia + age check");
  assert.equal(plantFullTitle(preferred), `${preferred} · ${site.name}`);
  assert.ok(plantFullTitle(preferred).length <= PLANT_TITLE_TOTAL_LIMIT);

  assert.equal(
    plantLeafTitle({ code: "00C", city: "", country: "China" }),
    "DOT 00C tire code: China plant + tire age",
  );
  assert.equal(
    plantLeafTitle({ code: "1V8", city: "Sipcot Industrialgummidipoondi Taluk Tiruvallur", country: "India" }),
    "DOT 1V8 tire code: India plant + tire age",
  );

  const bosnia = "Bosnia and Herzegovina";
  const countryPlant = `DOT 0A9 tire code: ${bosnia} plant + tire age`;
  const countryAge = `DOT 0A9 tire code: ${bosnia} + tire age`;
  const bosniaTitle = plantLeafTitle({ code: "0A9", city: "Visoko", country: bosnia });
  assert.equal(bosniaTitle, countryPlant.length <= limit ? countryPlant : countryAge);
  assert.match(bosniaTitle, /0A9/);
  assert.match(bosniaTitle, /tire/);
  assert.ok(plantFullTitle(bosniaTitle).length <= PLANT_TITLE_TOTAL_LIMIT);

  const bare = plantLeafTitle({ code: "ZZZ", city: "", country: "" });
  assert.equal(bare, "DOT ZZZ tire code + tire age");
});

test("a plant description leads with the code and counts recall rows from the caller", () => {
  const plant = {
    code: "05H",
    name: "Linglong International Europe D.O.O. Zrenjanin",
    city: "Zrenjanin",
    country: "Serbia",
  };
  const description = plantLeafDescription(plant, 0);
  assert.equal(
    description,
    `Tire DOT code 05H = Linglong International Europe, Zrenjanin, Serbia (NHTSA). ${PLANT_AGE_ACTION}`,
  );
  assert.equal(plantRecallFragment(0), "");
  assert.equal(plantRecallFragment(1), "1 recall filing listed.");
  assert.equal(plantRecallFragment(2), "2 recall filings listed.");
  assert.match(plantLeafDescription(plant, 2), /2 recall filings listed\.$/);
  assert.doesNotMatch(description, /recall/);

  const general = plantLeafDescription(
    {
      code: "045",
      name: "General Rubber (Thailand) Co., Ltd.",
      city: "A. Pluak Daeng",
      country: "Thailand",
    },
    1,
  );
  assert.match(general, /^Tire DOT code 045 = General Rubber,/);
  assert.match(general, /1 recall filing listed\.$/);
  assert.ok(general.length <= PLANT_DESCRIPTION_LIMIT);
  const withCity = `Tire DOT code 045 = General Rubber, A. Pluak Daeng, Thailand (NHTSA). ${PLANT_AGE_ACTION} 1 recall filing listed.`;
  if (withCity.length > PLANT_DESCRIPTION_LIMIT) assert.equal(general.includes("Pluak"), false);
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
  const titles = new Set();
  const descriptions = new Set();
  for (const plant of catalog.plants) {
    const recalls = plantByCode.get(plant.code).recalls.length;
    const title = plantLeafTitle(plant);
    const full = plantFullTitle(title);
    const description = plantLeafDescription(plant, recalls);
    assert.equal(titles.has(title), false, title);
    assert.equal(descriptions.has(description), false, description);
    titles.add(title);
    descriptions.add(description);
    assert.ok(title.length <= plantTitlePrefixLimit(), title);
    assert.ok(title.length <= PLANT_TITLE_PREFIX_PREFERENCE, title);
    assert.ok(full.length <= PLANT_TITLE_TOTAL_LIMIT, full);
    assert.ok(description.length <= 160, description);
    assert.ok(description.length <= PLANT_DESCRIPTION_LIMIT, description);
    assert.ok(title.includes(plant.code), title);
    assert.match(title, /tire/, title);
    assert.match(description, new RegExp(`^Tire DOT code ${plant.code} = `), description);
    assert.ok(description.includes(PLANT_AGE_ACTION), plant.code);
    assert.equal(BANNED_PLANT_COPY.test(title) ? title : "", "");
    assert.equal(BANNED_PLANT_COPY.test(description) ? description : "", "");
    if (plant.city && plant.country) {
      const preferred = `DOT ${plant.code} tire plant: ${plant.city}, ${plant.country} + age check`;
      if (preferred.length <= plantTitlePrefixLimit()) assert.equal(title, preferred, plant.code);
      else assert.match(title, new RegExp(`^DOT ${plant.code} tire code: ${plant.country}`), title);
    } else if (plant.country) {
      assert.match(title, new RegExp(`^DOT ${plant.code} tire code: ${plant.country}`), title);
    }
    const short = registrantShortName(plant.name, plant.city);
    const allowed = nameTokens(`${plant.name} ${plant.city} ${plant.country}`);
    for (const word of nameTokens(short)) assert.equal(allowed.has(word), true, `${plant.code} ${word}`);
    const fragment = plantRecallFragment(recalls);
    if (recalls > 0) {
      assert.equal(fragment, `${formatNumber(recalls)} recall ${recalls === 1 ? "filing" : "filings"} listed.`);
      assert.ok(description.endsWith(fragment), description);
    } else {
      assert.equal(fragment, "");
      assert.equal(description.includes("recall"), false, description);
    }
  }
  assert.equal(titles.size, catalog.plants.length);
  assert.equal(descriptions.size, catalog.plants.length);
});

test("the searched plant codes keep a place title and an age description", () => {
  for (const code of EXAMPLES) {
    const plant = catalog.getPlant(code.toLowerCase());
    assert.equal(plant.code, code);
    const recalls = plantByCode.get(plant.code).recalls.length;
    const title = plantLeafTitle(plant);
    const description = plantLeafDescription(plant, recalls);
    assert.match(title, new RegExp(`^DOT ${code} tire`));
    assert.match(description, new RegExp(`^Tire DOT code ${code} = `));
    assert.ok(description.includes(plant.country), description);
    const short = registrantShortName(plant.name, plant.city);
    const head = description.slice(description.indexOf("= ") + 2, description.indexOf(" (NHTSA)"));
    assert.ok(head.startsWith(short.split(" ").slice(0, 2).join(" ")) || head.startsWith(short), `${code} ${head}`);
    if (recalls) assert.ok(description.endsWith(plantRecallFragment(recalls)), description);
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
  assert.match(page, /Check this tire's age/);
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
