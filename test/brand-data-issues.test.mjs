import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  BRAND_DATA_ISSUES_HEADING,
  BRAND_DATA_ISSUES_HREF,
  BRAND_DATA_ISSUES_ID,
  BRAND_DATA_ISSUES_INTRO_AFTER,
  BRAND_DATA_ISSUES_INTRO_BEFORE,
  BRAND_DATA_ISSUES_INTRO_LINK,
  DOES_NOT_STORE,
  IN_THIS_FILE,
  LISTED_INDEX_GAP,
  LISTS_LINE_LEAD,
  NAME_MATCH_LEAD,
  NAME_TOKEN_MIN,
  NO_MAKER,
  PRODUCT_NAME_WORD,
  absentSentence,
  brandDataIssueText,
  brandDataIssuesFor,
  buildBrandDataIssues,
  committedBrandDataIssues,
  matchPhrase,
} from "../src/lib/brand-data-issues.js";
import { BANNED_BRAND_WORD } from "../src/lib/brand-pages.js";
import { catalog } from "../src/lib/catalog.js";
import { formatVerified } from "../src/lib/format.js";
import { buildKnownErrors, KNOWN_ERRORS_PATH } from "../src/lib/known-errors.js";
import { brandKey, buildCatalog, nameKey } from "../src/lib/normalize.js";
import { exampleComparisonPaths } from "../src/lib/compare-pages.js";
import { hubPaths } from "../src/lib/plant-hubs.js";
import { STATIC_INDEXABLE_PATHS, indexablePathSet } from "../src/lib/sitemap.js";
import { whoMakesPages } from "../src/lib/who-makes-pages.js";
import { WATCHED_LINES } from "../src/lib/watched-lines.js";

const BANNED_NOTE = /\b(best|recommend(?:ed|s|ing)?|made by|makes|manufactures)\b/i;

function meta() {
  return {
    verifiedAt: "2026-10-26T19:47:41.050Z",
    ratings: { source: "https://api.nhtsa.gov/tires?dataSet=ratings", rows: 0, fields: ["id", "brand", "tireline"] },
    plants: { source: "https://vpic.nhtsa.dot.gov/api/vehicles/GetEquipmentPlantCodes", yearRequested: 2026, fields: [] },
    recalls: { retrievedAt: "2026-10-26T19:47:41.050Z", source: "https://static.nhtsa.gov/odi/ffdd/rcl/FLAT_RCL_POST_2010.zip" },
  };
}

let nextId = 1;
function row(brand, tireline, size = "15") {
  nextId += 1;
  return { id: nextId, brand, tireline, size, const: "Radial", wear: "100", trac: "A", temp: "A", active: false };
}

function issueById(model, id) {
  return model.issues.find((issue) => issue.id === id) || null;
}

function names(items, field = "brand") {
  return items.map((item) => (field === "brand" ? item.brand.name : item[field]));
}

test("neighboring watched lines are noted, and a wider gap is a name match", () => {
  assert.equal(LISTED_INDEX_GAP, 2);
  assert.equal(NAME_TOKEN_MIN, 4);
  const ratings = [
    row("Aaa", "Mach 4 R302", "15"),
    row("Aaa", "Mach 4 R302", "16"),
    row("Bbb", "Mach 4 R302"),
    row("Ccc", "Plain"),
    row("Ddd", "Plain"),
    row("Eee", "Mach 4 R302"),
    row("Vercelli", "ADVAN A048"),
    row("Viking", "ADVAN A048", "15"),
    row("Viking", "ADVAN A048", "16"),
    row("Yokohama", "ADVAN Sport"),
    row("Yokohama", "ADVA"),
    row("Nokian", "P ZERO ROSSO"),
    row("Norauto", "P ZERO ROSSO"),
    row("Ohtsu", "Plain"),
    row("Panther", "Plain"),
    row("Pirelli", "P ZERO ROSSO", "15"),
    row("Pirelli", "P ZERO ROSSO", "16"),
    row("Solo", "Strada I"),
  ];
  const source = buildCatalog(ratings, [], meta());
  const model = buildBrandDataIssues(source);

  const mach = issueById(model, "mach-4-r302");
  assert.deepEqual(names(mach.listed), ["Aaa", "Bbb"]);
  assert.deepEqual(names(mach.matches), ["Eee"]);
  assert.equal(mach.matches[0].token, "");
  assert.equal(mach.matches[0].line.line, "Mach 4 R302");
  assert.equal(brandDataIssuesFor(source, "aaa").issues[0].rowsHere, 2);
  assert.equal(brandDataIssuesFor(source, "eee").issues[0].rowsHere, 1);
  assert.equal(brandDataIssuesFor(source, "ccc"), null);
  assert.match(mach.adjacency, /Those brand strings are next to one another/);

  const near = buildBrandDataIssues(
    buildCatalog(
      [row("Aaa", "Mach 4 R302"), row("Bbb", "Mach 4 R302"), row("Ccc", "Plain"), row("Ddd", "Mach 4 R302")],
      [],
      meta(),
    ),
  );
  const joined = issueById(near, "mach-4-r302");
  assert.deepEqual(names(joined.listed), ["Aaa", "Bbb", "Ddd"]);
  assert.equal(joined.matches.length, 0);
  assert.match(joined.adjacency, /Aaa and Bbb are next to one another/);
  assert.doesNotMatch(joined.adjacency, /Ddd/);

  const onlyGap = buildBrandDataIssues(
    buildCatalog([row("Bbb", "Mach 4 R302"), row("Ccc", "Plain"), row("Ddd", "Mach 4 R302")], [], meta()),
  );
  assert.equal(issueById(onlyGap, "mach-4-r302"), null);

  const advan = issueById(model, "advan-a048");
  assert.deepEqual(names(advan.listed), ["Vercelli", "Viking"]);
  assert.equal(advan.matches.length, 1);
  assert.equal(advan.matches[0].brand.name, "Yokohama");
  assert.equal(advan.matches[0].token, "ADVAN");
  assert.equal(advan.matches[0].line.line, "ADVAN Sport");
  assert.equal(brandDataIssuesFor(source, "yokohama").issues[0].rowsHere, 0);
  assert.equal(brandDataIssuesFor(source, "yokohama").issues[0].lineHref, "");
  assert.equal(brandDataIssuesFor(source, "viking").issues[0].rowsHere, 2);
  const yokohamaText = brandDataIssueText(brandDataIssuesFor(source, "yokohama"));
  assert.match(yokohamaText, new RegExp(`${LISTS_LINE_LEAD} Vercelli and Viking; ${NAME_MATCH_LEAD} Yokohama's ${PRODUCT_NAME_WORD} ADVAN Sport`));
  assert.match(yokohamaText, new RegExp(`${DOES_NOT_STORE} ADVAN A048 under Yokohama`));
  assert.equal(absentSentence(brandDataIssuesFor(source, "vercelli").issues[0], brandDataIssuesFor(source, "vercelli").issues[0].matches[0]).includes("ADVAN A048"), true);

  const zero = issueById(model, "p-zero-rosso");
  assert.deepEqual(names(zero.listed), ["Nokian", "Norauto"]);
  assert.equal(zero.matches.length, 1);
  assert.equal(zero.matches[0].brand.name, "Pirelli");
  assert.equal(zero.matches[0].token, "");
  assert.equal(brandDataIssuesFor(source, "pirelli").issues[0].rowsHere, 2);
  const pirelliText = brandDataIssueText(brandDataIssuesFor(source, "pirelli"));
  assert.match(pirelliText, /NHTSA lists this line under Nokian and Norauto; the line name matches Pirelli's product name P ZERO ROSSO/);
  assert.doesNotMatch(pirelliText, /does not store/);

  assert.equal(issueById(model, "strada-i"), null);
  assert.equal(brandDataIssuesFor(source, "solo"), null);

  const when = formatVerified(meta().verifiedAt);
  assert.match(brandDataIssuesFor(source, "aaa").caption, new RegExp(when));
  assert.match(brandDataIssuesFor(source, "aaa").caption, /\(UTC\)/);
});

test("a short shared token does not invent a name match", () => {
  const ratings = [row("Vercelli", "ADVAN A048"), row("Viking", "ADVAN A048"), row("Yokohama", "Cat"), row("Yokohama", "ADVA")];
  const model = buildBrandDataIssues(buildCatalog(ratings, [], meta()));
  const advan = issueById(model, "advan-a048");
  assert.deepEqual(names(advan.listed), ["Vercelli", "Viking"]);
  assert.equal(advan.matches.length, 0);
  const text = brandDataIssueText(brandDataIssuesFor(buildCatalog(ratings, [], meta()), "vercelli"));
  assert.match(text, /Those brand strings are next to one another/);
  assert.match(text, new RegExp(NO_MAKER.replace(".", "\\.")));
  assert.doesNotMatch(text, /product name/);
  assert.doesNotMatch(text, /Yokohama/);
});

function wholeWord(lineName, token) {
  return new RegExp(`(?:^|[^A-Za-z])${token}(?:[^A-Za-z]|$)`, "i").test(lineName);
}

function offlineIssues(sourceCatalog) {
  const ordered = sourceCatalog.brands;
  const indexBySlug = new Map(ordered.map((brand, index) => [brand.slug, index]));
  const byLine = new Map();
  const linesBySlug = new Map();
  for (const line of sourceCatalog.lines) {
    if (!byLine.has(line.lineKey)) byLine.set(line.lineKey, []);
    byLine.get(line.lineKey).push(line);
    if (!linesBySlug.has(line.brandSlug)) linesBySlug.set(line.brandSlug, []);
    linesBySlug.get(line.brandSlug).push(line);
  }
  const shape = [];
  for (const watched of WATCHED_LINES) {
    const lines = byLine.get(watched.key) || [];
    const holders = lines
      .map((line) => ({ slug: line.brandSlug, name: line.brand, index: indexBySlug.get(line.brandSlug), rows: line.rows.length, url: line.url, line: line.line }))
      .filter((item) => item.index != null)
      .sort((a, b) => a.index - b.index);
    const groups = [];
    for (const item of holders) {
      const last = groups.at(-1);
      if (last && item.index - last.at(-1).index <= LISTED_INDEX_GAP) last.push(item);
      else groups.push([item]);
    }
    const listed = groups
      .filter((group) => group.some((item, index) => index > 0 && item.index - group[index - 1].index === 1))
      .flat();
    if (!listed.length) continue;
    const listedSlugs = new Set(listed.map((item) => item.slug));
    const matches = holders
      .filter((item) => !listedSlugs.has(item.slug))
      .map((item) => ({ slug: item.slug, name: item.name, line: item.line, url: item.url, token: "", rows: item.rows }));
    if (watched.absentBrand) {
      const absent = ordered.find((brand) => brandKey(brand.name) === brandKey(watched.absentBrand));
      if (absent && !holders.some((item) => item.slug === absent.slug)) {
        const tokens = [...mostCommon(lines).matchAll(/[A-Za-z]{4,}/g)].map((match) => match[0]).filter((token) => token.length >= NAME_TOKEN_MIN);
        let best = null;
        for (const line of linesBySlug.get(absent.slug) || []) {
          const shared = tokens.filter((token) => wholeWord(line.line, token));
          if (!shared.length) continue;
          const token = [...shared].sort((a, b) => b.length - a.length || a.localeCompare(b, "en"))[0];
          if (
            !best ||
            token.length > best.token.length ||
            (token.length === best.token.length && line.rows.length > best.rows) ||
            (token.length === best.token.length && line.rows.length === best.rows && line.line.localeCompare(best.line, "en") < 0)
          ) {
            best = { slug: absent.slug, name: absent.name, line: line.line, url: line.url, token, rows: line.rows.length };
          }
        }
        if (best) matches.push(best);
      }
    }
    matches.sort((a, b) => Number(Boolean(a.token)) - Number(Boolean(b.token)) || a.name.localeCompare(b.name, "en"));
    shape.push({
      id: watched.id,
      lineName: mostCommon(lines),
      listed: listed.map((item) => ({ slug: item.slug, name: item.name, rows: item.rows, url: item.url })),
      matches: matches.map((item) => ({ slug: item.slug, name: item.name, line: item.line, url: item.url, token: item.token, rows: item.token ? 0 : item.rows })),
    });
  }
  return shape;
}

function mostCommon(lines) {
  const counts = new Map();
  for (const line of lines) counts.set(line.line, (counts.get(line.line) || 0) + line.rows.length);
  let best = "";
  let bestCount = -1;
  for (const [spelling, count] of counts) {
    if (count > bestCount || (count === bestCount && spelling.localeCompare(best, "en") < 0)) {
      best = spelling;
      bestCount = count;
    }
  }
  return best;
}

function libraryShape(model) {
  return model.issues
    .map((issue) => ({
      id: issue.id,
      lineName: issue.lineName,
      listed: issue.listed.map((item) => ({ slug: item.brand.slug, name: item.brand.name, rows: item.line.rows.length, url: item.line.url })),
      matches: issue.matches.map((item) => ({
        slug: item.brand.slug,
        name: item.brand.name,
        line: item.line.line,
        url: item.line.url,
        token: item.token,
        rows: item.token ? 0 : item.line.rows.length,
      })),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

test("committed brand data issues follow the watched lines and the rows", () => {
  const ratings = JSON.parse(readFileSync("data/ratings.json", "utf8"));
  const plants = JSON.parse(readFileSync("data/plants.json", "utf8"));
  const savedMeta = JSON.parse(readFileSync("data/meta.json", "utf8"));
  const recalls = JSON.parse(readFileSync("data/recalls.json", "utf8"));
  const source = buildCatalog(ratings, plants, savedMeta);
  const model = buildBrandDataIssues(source);
  assert.deepEqual(libraryShape(model), offlineIssues(source).sort((a, b) => a.id.localeCompare(b.id)));
  assert.equal(model.bySlug.size, committedBrandDataIssues.bySlug.size);

  const paths = indexablePathSet();
  const when = formatVerified(savedMeta.verifiedAt);
  const copy = [BRAND_DATA_ISSUES_HEADING, BRAND_DATA_ISSUES_INTRO_BEFORE, BRAND_DATA_ISSUES_INTRO_LINK, BRAND_DATA_ISSUES_INTRO_AFTER, NO_MAKER];
  for (const page of model.bySlug.values()) {
    assert.match(page.caption, new RegExp(when));
    assert.match(page.caption, /does not name a maker/);
    const text = brandDataIssueText(page);
    copy.push(text);
    assert.equal(BANNED_BRAND_WORD.test(text), false, text.match(BANNED_BRAND_WORD)?.[0]);
    assert.equal(BANNED_NOTE.test(text), false, text.match(BANNED_NOTE)?.[0]);
    for (const issue of page.issues) {
      const issueText = brandDataIssueText({ ...page, issues: [issue] });
      assert.equal(WATCHED_LINES.some((watched) => watched.id === issue.id), true, issue.id);
      if (issue.matches.length) {
        assert.match(issueText, new RegExp(`${LISTS_LINE_LEAD} .*; ${NAME_MATCH_LEAD} `));
        for (const match of issue.matches) {
          assert.match(issueText, new RegExp(matchPhrase(match).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
          assert.equal(paths.has(match.lineHref), true, match.lineHref);
          assert.equal(paths.has(match.brandHref.split("#")[0]), true, match.brandHref);
          assert.equal(match.brandHref.endsWith(`#${BRAND_DATA_ISSUES_ID}`), true);
          const target = model.bySlug.get(source.brands.find((brand) => brand.url === match.brandHref.split("#")[0]).slug);
          assert.ok(target, match.brandHref);
        }
      } else {
        assert.doesNotMatch(issueText, new RegExp(PRODUCT_NAME_WORD));
      }
      assert.match(issueText, new RegExp(NO_MAKER.replace(".", "\\.")));
      if (issue.lineHref) assert.equal(paths.has(issue.lineHref), true, issue.lineHref);
      for (const link of issue.listedLinks) {
        const path = link.href.split("#")[0];
        assert.equal(paths.has(path), true, link.href);
        assert.equal(link.href.endsWith(`#${BRAND_DATA_ISSUES_ID}`), true);
        assert.ok(model.bySlug.has(source.brands.find((brand) => brand.url === path).slug));
      }
      const own = source.lines.find((line) => line.brandSlug === page.slug && line.lineKey === nameKey(issue.lineName));
      assert.equal(issue.rowsHere, own ? own.rows.length : 0, `${page.slug} ${issue.id}`);
    }
  }
  assert.equal(BANNED_NOTE.test(copy.join("\n")), false);

  const report = buildKnownErrors({ catalog: source, ratings, recalls });
  for (const group of report.repeatedLines) {
    assert.match(group.handling, /brand data issues note/);
    assert.match(group.handling, /does not name a maker/);
    assert.equal(BANNED_NOTE.test(group.handling), false, group.handling);
  }

  const page = readFileSync("src/pages/brands/[brand].astro", "utf8");
  const blockStart = page.indexOf("dataIssues ?");
  assert.ok(blockStart > 0);
  const block = page.slice(blockStart, page.indexOf("profile.uplink", blockStart));
  assert.match(block, /id=\{BRAND_DATA_ISSUES_ID\}/);
  assert.match(block, /dataIssues\.caption/);
  assert.match(block, /LISTS_LINE_LEAD/);
  assert.match(block, /NAME_MATCH_LEAD/);
  assert.match(block, /PRODUCT_NAME_WORD/);
  assert.match(block, /NO_MAKER/);
  assert.match(block, /BRAND_DATA_ISSUES_HREF/);
  assert.doesNotMatch(block, /noindex|canonical|robots/i);
  assert.equal(BANNED_NOTE.test(block), false, block.match(BANNED_NOTE)?.[0]);

  const known = readFileSync("src/pages/methodology/known-errors.astro", "utf8");
  assert.match(known, /id="repeated-names"/);
  assert.match(known, /one place away/);
  assert.match(known, /four or more letters/);
  assert.match(known, /does not name a maker/);
  assert.equal(BRAND_DATA_ISSUES_HREF, `${KNOWN_ERRORS_PATH}#repeated-names`);
  assert.equal([...paths].some((path) => path.includes("brand-data-issues")), false);

  const expected = new Set(STATIC_INDEXABLE_PATHS);
  for (const brand of catalog.brands) expected.add(brand.url);
  for (const line of catalog.lines) expected.add(line.url);
  for (const plant of catalog.plants) expected.add(plant.url);
  for (const path of hubPaths) expected.add(path);
  for (const who of whoMakesPages) expected.add(who.url);
  for (const path of exampleComparisonPaths) expected.add(path);
  assert.equal(paths.size, expected.size);
  for (const path of paths) assert.equal(expected.has(path), true, path);

  const pages = [...model.bySlug.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
  console.log(`brand data issue pages: ${pages.length}`);
  for (const item of pages) {
    const bits = item.issues.map((issue) => {
      const match = issue.matches.map((entry) => `${entry.brand}${entry.token ? `:${entry.token}` : ""}`).join("+");
      return `${issue.lineName} rows=${issue.rowsHere}${match ? ` match=${match}` : ""}`;
    });
    console.log(`${item.name}: ${bits.join("; ")}`);
  }
});
