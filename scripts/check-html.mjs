import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { HtmlValidate } from "html-validate";
import { gearLinks } from "../src/lib/affiliates.js";
import { catalog, ratingRows } from "../src/lib/catalog.js";
import { BANNED_LONG_WORD, LONG_TREADWEAR_PATH, longTreadwearReport } from "../src/lib/long-treadwear.js";
import { BANNED_RECALL_ADVICE, NHTSA_RECALLS_URL, RECALLS_PATH, TIN_LIMIT, USTMA_RECALL_LOOKUP_URL } from "../src/lib/recall-list.js";
import { BANNED_GRADE_WORD, GRADE_VARIES_ID, SIZE_VARIANCE_PATH, lineSizeVariance } from "../src/lib/size-variance.js";
import {
  BANNED_OE_WORD,
  OE_DEFINITION_QUOTE,
  OE_DEFINITION_SENTENCE,
  OE_LINE_NAMES_HEADING,
  OE_LINE_NAMES_HREF,
  OE_LINE_NAMES_ID,
  OE_STATUTE_URL,
  oeLineNamesReport,
  oeStatuteRetrievedLabel,
  oeTableCaption,
} from "../src/lib/oe-variants.js";
import {
  BANNED_LOW_WORD,
  LOW_TREADWEAR_HEADING,
  LOW_TREADWEAR_ID,
  TEMPERATURE_GRADES_HREF,
  lowTreadwearReport,
} from "../src/lib/low-treadwear.js";
import { BANNED_VERDICT, MILES_FORMULA, TREADWEAR_NUMBERS_PATH } from "../src/lib/treadwear-numbers.js";
import {
  BANNED_VERDICT as BANNED_STUDY,
  TREADWEAR_VS_TRACTION_PATH,
  treadwearTractionReport,
} from "../src/lib/treadwear-vs-traction.js";
import {
  BANNED_VERDICT as BANNED_TRACTION,
  ECFR_RETRIEVED,
  ECFR_TRACTION_URL,
  FR_RETRIEVED,
  FR_TRACTION_URL,
  TRACTION_GRADES_PATH,
  ecfrRetrievedLabel,
  frRetrievedLabel,
  tractionGradesReport,
} from "../src/lib/traction-grades.js";
import { BANNED_AGE_VERDICT, TIRE_AGE_PATH, TIRE_AGE_SOURCES, tireAgeRetrievedLabel } from "../src/lib/tire-age.js";
import { formatNumber } from "../src/lib/format.js";
import {
  ACROSS_BRANDS_HREF,
  ACROSS_BRANDS_ID,
  BANNED_ACROSS_WORD,
  ECFR_UTQG_URL,
  METHODOLOGY_PATH,
  RATINGS_PATH,
  TIRE_REVIEW_URL,
  UTQG_GRADES_PATH,
  acrossBrandsReport,
  ecfrRetrievedLabel as acrossEcfrRetrievedLabel,
  tireReviewPublishedLabel,
} from "../src/lib/utqg-across-brands.js";
import {
  BANNED_TEMPERATURE_WORD,
  ECFR_TEMPERATURE_URL,
  GRADE_C_STANDARD_QUOTE,
  KNOWN_ERRORS_INVALID_HREF,
  SPEED_STAGE_QUOTE,
  TEMPERATURE_GRADES_ID,
  TEST_WHEEL_QUOTE,
  ecfrRetrievedLabel as temperatureRetrievedLabel,
  temperatureGradesReport,
  temperatureShare,
} from "../src/lib/temperature-grades.js";
import {
  BANNED_DOT_WORD,
  DOT_GUIDE_PATH,
  ECFR_TIN_URL,
  FR_PREFIX_NOTE,
  FR_PREFIX_QUOTE,
  FR_TIN_URL,
  METHODOLOGY_CAVEAT_HREF,
  OLD_TO_NEW_ID,
  oldToNewReport,
} from "../src/lib/dot-old-to-new.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const site = "https://treadgrade.com";
const errors = [];

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) files.push(...walk(path));
    else if (entry.endsWith(".html")) files.push(path);
  }
  return files;
}

function publicPath(rel) {
  const path = rel.replaceAll("\\", "/");
  if (path === "/404.html") return "/404.html";
  if (path === "/index.html") return "/";
  if (path.endsWith("/index.html")) return path.slice(0, -"index.html".length);
  return path;
}

function expectedCanonical(file) {
  const rel = file.slice(dist.length).replaceAll("\\", "/");
  if (rel === "/404.html") return `${site}/404.html`;
  if (rel === "/index.html") return `${site}/`;
  if (rel.endsWith("/index.html")) return site + rel.slice(0, -"index.html".length);
  return site + rel;
}

function visibleText(html) {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/\s+/g, " ");
}

function redirectTarget(html) {
  const match = html.match(/<meta http-equiv="refresh" content="0;url=([^"]+)">/);
  return match ? match[1] : "";
}

const validator = new HtmlValidate({
  extends: ["html-validate:recommended"],
  elements: [
    "html5",
    {
      // Impact.com's site-verification tag uses value=, which is not a standard meta attribute.
      meta: {
        attributes: {
          value: {},
        },
      },
    },
  ],
  rules: {
    "long-title": "off",
    "no-trailing-whitespace": "off",
    "void-style": "off",
    "tel-non-breaking": "off",
    "prefer-native-element": "off",
    "no-inline-style": "off",
    "svg-focusable": "off",
    "script-type": "off",
    "wcag/h63": "off",
    "input-missing-label": "error",
    // A checkbox group shares one name so the query string can repeat it.
    "form-dup-name": ["error", { shared: ["radio", "button", "reset", "submit", "checkbox"] }],
  },
});

const linesByPath = new Map(catalog.lines.map((line) => [line.url, line]));
const longTreadwear = longTreadwearReport(catalog);
const gradeVariesId = `id="${GRADE_VARIES_ID}"`;
const gearHrefs = gearLinks().map((link) => link.href);
const gearPages = new Set(["/guides/utqg-grades/", "/guides/tire-pressure-and-roadside-kit/"]);

function hrefForms(href) {
  return new Set([href, href.replaceAll("&", "&amp;"), href.replaceAll("&", "&#38;"), href.replaceAll("&", "&#038;")]);
}

function checkGearPage(path, rel, html) {
  if (gearPages.has(path)) {
    const attrs = [...html.matchAll(/\bhref="([^"]*)"/g)].map((match) => match[1]);
    gearHrefs.forEach((href) => {
      if (!attrs.some((attr) => hrefForms(href).has(attr))) errors.push(`${rel}: gear href is not the Awin URL (${href})`);
    });
    const block = html.match(/<aside class="card" aria-labelledby="gear-heading">[\s\S]*?<\/aside>/);
    if (!block) errors.push(`${rel}: missing roadside gear block`);
    else {
      if (!block[0].includes('rel="sponsored nofollow noopener"')) errors.push(`${rel}: gear link rel`);
      if (/<(?:script|img)\b/i.test(block[0])) errors.push(`${rel}: gear block has a script or image`);
      const text = visibleText(block[0]);
      if (/\$|\bpsi\b|\brating\b|\bstars\b/i.test(text)) errors.push(`${rel}: gear block shows a price, spec, or rating`);
      if (!text.includes("AstroAI through the Awin network")) errors.push(`${rel}: gear disclosure`);
    }
    return;
  }
  if (html.includes("awin1.com")) errors.push(`${rel}: unexpected Awin URL`);
  if (path === "/affiliate-disclosure/") {
    if (!html.includes("an AstroAI link on TreadGrade is used.")) {
      errors.push(`${rel}: disclosure description`);
    }
    if (!html.includes("Those links go to AstroAI through the Awin network.")) {
      errors.push(`${rel}: disclosure does not name AstroAI through Awin`);
    }
    if (html.includes("Roadside-gear links to AstroAI through the Awin network are not configured.")) {
      errors.push(`${rel}: disclosure still says AstroAI links are off`);
    }
    if (!html.includes("No Awin script, tracking pixel, or image is loaded on this site.")) {
      errors.push(`${rel}: disclosure script sentence`);
    }
  }
  if (path === "/privacy/") {
    if (!html.includes("leaves this site for AstroAI through the Awin network.")) {
      errors.push(`${rel}: privacy does not name the AstroAI link`);
    }
    if (!html.includes("This site does not load an Awin script, tracking pixel, or image.")) {
      errors.push(`${rel}: privacy script sentence`);
    }
    if (html.includes("Roadside-gear links to AstroAI through Awin are off.")) {
      errors.push(`${rel}: privacy still says AstroAI links are off`);
    }
  }
  if (path === "/about/") {
    if (!html.includes("AstroAI roadside-gear links are labeled and disclosed. This site does not load an Awin script.")) {
      errors.push(`${rel}: about wording`);
    }
    if (html.includes("AstroAI gear links are off.")) errors.push(`${rel}: about still says AstroAI links are off`);
  }
}

const files = walk(dist);
for (const file of files) {
  const html = readFileSync(file, "utf8");
  const rel = file.slice(dist.length);
  if (!html.startsWith("<!DOCTYPE html>")) errors.push(`${rel}: missing doctype`);
  if (!/<html[^>]*\slang="en"/.test(html)) errors.push(`${rel}: missing lang`);
  const titles = [...html.matchAll(/<title>([^<]*)<\/title>/g)];
  if (titles.length !== 1 || !titles[0][1].trim()) errors.push(`${rel}: title`);
  const descriptions = [...html.matchAll(/<meta name="description" content="([^"]*)">/g)];
  if (descriptions.length !== 1 || descriptions[0][1].trim().length < 40) errors.push(`${rel}: description`);
  const canonicals = [...html.matchAll(/<link rel="canonical" href="([^"]+)">/g)];
  const refresh = redirectTarget(html);
  const selfCanonical = expectedCanonical(file);
  if (canonicals.length !== 1) errors.push(`${rel}: canonical ${canonicals[0]?.[1] ?? "missing"}`);
  else if (refresh) {
    if (canonicals[0][1] !== refresh) errors.push(`${rel}: redirect canonical ${canonicals[0][1]} != ${refresh}`);
    if (canonicals[0][1] === selfCanonical) errors.push(`${rel}: redirect canonical points at itself`);
    if (!html.includes('name="robots" content="noindex"')) errors.push(`${rel}: redirect missing noindex`);
    let targetPath = "";
    try {
      targetPath = new URL(refresh).pathname;
    } catch {
      errors.push(`${rel}: redirect target is not a URL`);
    }
    if (targetPath && !targetPath.endsWith("/")) errors.push(`${rel}: redirect target should use a trailing slash`);
  } else if (canonicals[0][1] !== selfCanonical) {
    errors.push(`${rel}: canonical ${canonicals[0][1]} != ${selfCanonical}`);
  }
  const h1 = html.match(/<h1\b/g) || [];
  if (h1.length !== 1) errors.push(`${rel}: ${h1.length} h1`);
  if (!html.includes('id="main"')) errors.push(`${rel}: main`);
  const path = publicPath(rel);
  if (path.startsWith("/plants/") && html.includes('content="noindex"')) errors.push(`${rel}: plant page is noindex`);
  if (path === "/compare/" || path.startsWith("/compare/")) {
    const banned = visibleText(html).match(/\b(best|better|winner|safest|popular)\b/i);
    if (banned) errors.push(`${rel}: banned word ${banned[1]}`);
  }
  if (path === TRACTION_GRADES_PATH) {
    const text = visibleText(html);
    const banned = text.match(BANNED_TRACTION);
    if (banned) errors.push(`${rel}: banned traction verdict ${banned[1]}`);
    if (!text.includes("assigned by the manufacturer")) errors.push(`${rel}: missing manufacturer-assigned caveat`);
    const retrieved = ecfrRetrievedLabel(ECFR_RETRIEVED);
    const frRetrieved = frRetrievedLabel(FR_RETRIEVED);
    if (!html.includes(ECFR_TRACTION_URL)) errors.push(`${rel}: missing eCFR URL`);
    if (!text.includes(retrieved)) errors.push(`${rel}: missing eCFR retrieved date`);
    if (!html.includes(FR_TRACTION_URL)) errors.push(`${rel}: missing Federal Register URL`);
    if (!text.includes(frRetrieved)) errors.push(`${rel}: missing Federal Register retrieved date`);
    const plain = html.replaceAll("&amp;", "&");
    for (const match of plain.matchAll(/href="(https:\/\/www\.ecfr\.gov[^"]*)"/g)) {
      const at = match.index ?? 0;
      const window = visibleText(plain.slice(Math.max(0, at - 500), at + 700));
      if (!window.includes(retrieved)) errors.push(`${rel}: eCFR link missing retrieved date`);
    }
    for (const match of plain.matchAll(/href="(https:\/\/www\.govinfo\.gov[^"]*FR-1996-09-09[^"]*)"/g)) {
      const at = match.index ?? 0;
      const window = visibleText(plain.slice(Math.max(0, at - 500), at + 700));
      if (!window.includes(frRetrieved)) errors.push(`${rel}: Federal Register link missing retrieved date`);
    }
    const tractionReport = tractionGradesReport(ratingRows, catalog);
    for (const item of tractionReport.watched) {
      if (!html.includes(`href="${item.url}"`)) errors.push(`${rel}: missing tire line ${item.url}`);
    }
    for (const row of tractionReport.outsideRows) {
      if (row.url && !html.includes(`href="${row.url}"`)) errors.push(`${rel}: missing outside line ${row.url}`);
    }
    for (const href of ["/guides/utqg-grades/", ACROSS_BRANDS_HREF, "/guides/treadwear-numbers/", "/guides/no-utqg-rating/", "/ratings/", "/methodology/"]) {
      if (!html.includes(`href="${href}"`)) errors.push(`${rel}: missing ${href}`);
    }
    const tables = html.match(/<table\b/g) || [];
    const captions = html.match(/<caption\b/g) || [];
    if (!tables.length || captions.length !== tables.length) errors.push(`${rel}: ${tables.length} tables and ${captions.length} captions`);
  }
  if (path === TREADWEAR_VS_TRACTION_PATH) {
    const text = visibleText(html);
    const banned = text.match(BANNED_STUDY);
    if (banned) errors.push(`${rel}: banned study verdict ${banned[1]}`);
    if (!text.includes("assigned by the manufacturer")) errors.push(`${rel}: missing manufacturer-assigned caveat`);
    if (!text.includes("lab-audited")) errors.push(`${rel}: missing lab-audited caveat`);
    const retrieved = ecfrRetrievedLabel(ECFR_RETRIEVED);
    if (!html.includes(ECFR_TRACTION_URL)) errors.push(`${rel}: missing eCFR URL`);
    if (!text.includes(retrieved)) errors.push(`${rel}: missing eCFR retrieved date`);
    const plain = html.replaceAll("&amp;", "&");
    for (const match of plain.matchAll(/href="(https:\/\/www\.ecfr\.gov[^"]*)"/g)) {
      const at = match.index ?? 0;
      const window = visibleText(plain.slice(Math.max(0, at - 500), at + 700));
      if (!window.includes(retrieved)) errors.push(`${rel}: eCFR link missing retrieved date`);
    }
    const study = treadwearTractionReport(ratingRows, catalog);
    for (const row of study.outsideRows) {
      if (row.url && !html.includes(`href="${row.url}"`)) errors.push(`${rel}: missing tire line ${row.url}`);
    }
    for (const href of [
      "/guides/traction-grades/",
      "/guides/utqg-grades/",
      "/guides/treadwear-numbers/",
      "/lists/long-treadwear-high-traction/",
      "/ratings/",
      "/methodology/",
    ]) {
      if (!html.includes(`href="${href}"`)) errors.push(`${rel}: missing ${href}`);
    }
    if (study.row.heatmap.max > 0 && !html.includes('class="num heat"')) errors.push(`${rel}: heatmap has no shaded cell`);
    const tables = html.match(/<table\b/g) || [];
    const captions = html.match(/<caption\b/g) || [];
    if (!tables.length || captions.length !== tables.length) errors.push(`${rel}: ${tables.length} tables and ${captions.length} captions`);
  }
  if (path === TREADWEAR_NUMBERS_PATH) {
    const text = visibleText(html);
    const banned = text.match(BANNED_VERDICT);
    if (banned) errors.push(`${rel}: banned verdict ${banned[1]}`);
    const miles = text.match(MILES_FORMULA);
    if (miles) errors.push(`${rel}: treadwear-to-miles formula ${miles[0]}`);
    if (!text.includes("not a mileage promise")) errors.push(`${rel}: missing mileage caveat`);
    if (!html.includes('href="/ratings/"')) errors.push(`${rel}: missing ratings link`);
    if (!html.includes('href="/lists/highest-treadwear/"')) errors.push(`${rel}: missing highest-treadwear link`);
    if (!html.includes('href="/compare/"')) errors.push(`${rel}: missing compare link`);
    if (!html.includes('href="/methodology/"')) errors.push(`${rel}: missing methodology link`);
    if (!html.includes('href="/guides/utqg-grades/"')) errors.push(`${rel}: missing UTQG guide link`);
    if (!html.includes(`href="${ACROSS_BRANDS_HREF}"`)) errors.push(`${rel}: missing across-brands link`);
    if (!html.includes(`href="${SIZE_VARIANCE_PATH}"`)) errors.push(`${rel}: missing size-variance link`);
    const low = lowTreadwearReport(catalog);
    if (!html.includes(`id="${LOW_TREADWEAR_ID}"`)) errors.push(`${rel}: missing low-treadwear anchor`);
    if (!text.includes(LOW_TREADWEAR_HEADING)) errors.push(`${rel}: missing low-treadwear heading`);
    if (!html.includes(`href="${TEMPERATURE_GRADES_HREF}"`)) errors.push(`${rel}: missing temperature-grades link`);
    const start = html.indexOf(`id="${LOW_TREADWEAR_ID}"`);
    const end = html.indexOf("<h2", start + 1);
    const sectionHtml = start >= 0 && end > start ? html.slice(start, end) : "";
    const authored = visibleText(sectionHtml.replace(/<tbody>[\s\S]*?<\/tbody>/g, " "));
    const bannedLow = authored.match(BANNED_LOW_WORD);
    if (bannedLow) errors.push(`${rel}: banned low-treadwear word ${bannedLow[0]}`);
    const linesTable = [...html.matchAll(/<table\b[\s\S]*?<\/table>/g)]
      .map((match) => match[0])
      .find((table) => table.includes("lowest usable treadwear"));
    if (!linesTable) errors.push(`${rel}: missing lowest-treadwear table`);
    else {
      const body = linesTable.match(/<tbody>([\s\S]*?)<\/tbody>/);
      const rows = body ? [...body[1].matchAll(/<tr\b[\s\S]*?<\/tr>/g)] : [];
      if (rows.length !== low.lines.length) errors.push(`${rel}: ${rows.length} low-treadwear rows`);
      low.lines.forEach((line, index) => {
        const rowHtml = rows[index]?.[0] || "";
        if (!rowHtml.includes(`href="${line.url}"`)) errors.push(`${rel}: low row ${index} missing ${line.url}`);
        if (!rowHtml.includes(`>${line.min}<`)) errors.push(`${rel}: low row ${index} treadwear ${line.min}`);
      });
    }
  }
  if (path === TIRE_AGE_PATH) {
    const text = visibleText(html);
    const banned = text.match(BANNED_AGE_VERDICT);
    if (banned) errors.push(`${rel}: banned age verdict ${banned[1]}`);
    const table = html.match(/<table\b[\s\S]*?<\/table>/);
    const body = table?.[0].match(/<tbody>([\s\S]*?)<\/tbody>/);
    const rows = body ? [...body[1].matchAll(/<tr\b[\s\S]*?<\/tr>/g)] : [];
    if (rows.length !== TIRE_AGE_SOURCES.length) errors.push(`${rel}: ${rows.length} position rows`);
    const retrieved = tireAgeRetrievedLabel(TIRE_AGE_SOURCES[0].retrieved);
    rows.forEach((row, index) => {
      const source = TIRE_AGE_SOURCES[index];
      if (!row[0].includes(`href="${source.url}"`)) errors.push(`${rel}: row ${index} missing ${source.url}`);
      if (!row[0].includes(retrieved)) errors.push(`${rel}: row ${index} missing retrieval date`);
      if (!row[0].includes(source.organisation)) errors.push(`${rel}: row ${index} missing organisation`);
    });
    for (const href of ["/decoder/", "/guides/tire-date-code/", "/guides/dot-code/#age", "/recalls/", "/methodology/"]) {
      if (!html.includes(`href="${href}"`) && !html.includes(`href="${href.split("#")[0]}`)) {
        errors.push(`${rel}: missing ${href}`);
      }
    }
    if (!html.includes('href="/decoder/?tin=2319"')) errors.push(`${rel}: missing 2319 decoder link`);
  }
  if (path === SIZE_VARIANCE_PATH) {
    const banned = visibleText(html).match(BANNED_GRADE_WORD);
    if (banned) errors.push(`${rel}: banned word ${banned[1]}`);
    const start = html.indexOf(`id="${OE_LINE_NAMES_ID}"`);
    if (start < 0) errors.push(`${rel}: missing #${OE_LINE_NAMES_ID}`);
    else {
      const next = html.indexOf("<h2", start + 1);
      const section = html.slice(start, next === -1 ? html.length : next);
      const text = visibleText(section);
      const oeBanned = text.match(BANNED_OE_WORD);
      if (oeBanned) errors.push(`${rel}: banned word ${oeBanned[1]}`);
      if (!text.includes(OE_DEFINITION_SENTENCE)) errors.push(`${rel}: missing OE definition`);
      if (!text.includes(OE_DEFINITION_QUOTE)) errors.push(`${rel}: missing OE statute quote`);
      if (!text.includes(oeStatuteRetrievedLabel())) errors.push(`${rel}: missing statute retrieved date`);
      if (!section.includes(OE_STATUTE_URL)) errors.push(`${rel}: missing statute URL`);
      if (!text.includes(OE_LINE_NAMES_HEADING)) errors.push(`${rel}: missing OE heading`);
      if (text.indexOf(OE_DEFINITION_SENTENCE) > text.indexOf("literal text (OE)")) {
        errors.push(`${rel}: OE definition is below the counts`);
      }
      const oeReport = oeLineNamesReport(catalog, ratingRows);
      if (!text.includes(oeTableCaption(oeReport))) errors.push(`${rel}: missing OE caption`);
      const body = section.match(/<tbody>([\s\S]*?)<\/tbody>/);
      const bodyRows = body ? [...body[1].matchAll(/<tr\b[\s\S]*?<\/tr>/g)] : [];
      if (bodyRows.length !== oeReport.lines.length) errors.push(`${rel}: ${bodyRows.length} OE rows`);
      oeReport.lines.forEach((line, index) => {
        const rowHtml = bodyRows[index]?.[0] || "";
        const rowText = visibleText(rowHtml).replaceAll("&lt;", "<").replaceAll("&gt;", ">");
        if (!rowHtml.includes(`href="${line.brandUrl}"`)) errors.push(`${rel}: OE row ${index} missing ${line.brandUrl}`);
        if (!rowHtml.includes(`href="${line.url}"`)) errors.push(`${rel}: OE row ${index} missing ${line.url}`);
        if (!rowText.includes(line.line)) errors.push(`${rel}: OE row ${index} missing ${line.line}`);
      });
      if (!text.includes("does not name a vehicle")) errors.push(`${rel}: missing the vehicle caveat`);
    }
  }
  if (path.startsWith("/brands/") && path !== "/brands/" && html.includes('id="lines"')) {
    const brand = catalog.brands.find((item) => item.url === path);
    const oeReport = oeLineNamesReport(catalog, ratingRows);
    const expected = brand ? oeReport.lines.some((line) => line.brandSlug === brand.slug) : false;
    const present = html.includes(`href="${OE_LINE_NAMES_HREF}"`);
    if (expected !== present) errors.push(`${rel}: OE link is ${present ? "shown" : "hidden"}`);
  }
  if (path === LONG_TREADWEAR_PATH) {
    const text = visibleText(html);
    const banned = text.match(BANNED_LONG_WORD);
    if (banned) errors.push(`${rel}: banned word ${banned[1]}`);
    if (!text.includes("assigned by the manufacturer")) errors.push(`${rel}: missing manufacturer-assigned caveat`);
    if (!text.includes("some sizes") && longTreadwear.someSizesCount) errors.push(`${rel}: missing some-sizes flag`);
    const body = html.match(/<tbody>([\s\S]*?)<\/tbody>/);
    const rows = body ? [...body[1].matchAll(/<tr\b/g)] : [];
    if (rows.length !== longTreadwear.lineCount) errors.push(`${rel}: ${rows.length} table rows`);
    for (const href of ["/guides/treadwear-numbers/", "/guides/utqg-grades/", "/lists/highest-treadwear/", "/guides/", "/ratings/"]) {
      if (!html.includes(`href="${href}"`)) errors.push(`${rel}: missing ${href}`);
    }
    const hrefs = [...html.matchAll(/\bhref="([^"]*)"/g)].map((match) => match[1].replaceAll("&amp;", "&").replaceAll("&#38;", "&"));
    if (
      !hrefs.some(
        (href) =>
          href.startsWith("/ratings/?") &&
          href.includes("wearMin=700") &&
          href.includes("traction=AA") &&
          href.includes("traction=A") &&
          href.includes("temp=A"),
      )
    ) {
      errors.push(`${rel}: missing ratings filter link`);
    }
    for (const entry of longTreadwear.lines) {
      if (!html.includes(`href="${entry.line.url}"`)) errors.push(`${rel}: missing tire line ${entry.line.url}`);
    }
  }
  if (path === UTQG_GRADES_PATH) {
    const start = html.indexOf(`id="${ACROSS_BRANDS_ID}"`);
    if (start < 0) errors.push(`${rel}: missing #${ACROSS_BRANDS_ID}`);
    else {
      const next = html.indexOf("<h2", start + 1);
      const section = html.slice(start, next === -1 ? html.length : next);
      const text = visibleText(section);
      const banned = text.match(BANNED_ACROSS_WORD);
      if (banned) errors.push(`${rel}: banned word ${banned[1]}`);
      if (!text.includes("not a quality ranking")) errors.push(`${rel}: caption missing the ranking limit`);
      if (!text.includes("no routine audits")) errors.push(`${rel}: missing the Tire Review audit clause`);
      if (!text.includes(acrossEcfrRetrievedLabel())) errors.push(`${rel}: missing eCFR retrieved date`);
      if (!text.includes(tireReviewPublishedLabel())) errors.push(`${rel}: missing Tire Review date`);
      if (!section.includes(ECFR_UTQG_URL)) errors.push(`${rel}: missing eCFR URL`);
      if (!section.includes(TIRE_REVIEW_URL)) errors.push(`${rel}: missing Tire Review URL`);
      for (const href of [SIZE_VARIANCE_PATH, RATINGS_PATH, METHODOLOGY_PATH]) {
        if (!section.includes(`href="${href}"`)) errors.push(`${rel}: across-brands missing ${href}`);
      }
      const body = section.match(/<tbody>([\s\S]*?)<\/tbody>/);
      const bodyRows = body ? [...body[1].matchAll(/<tr\b[\s\S]*?<\/tr>/g)] : [];
      const report = acrossBrandsReport(catalog);
      if (bodyRows.length !== report.brands.length) {
        errors.push(`${rel}: ${bodyRows.length} across-brand rows`);
      }
      report.brands.forEach((brand, index) => {
        const rowHtml = bodyRows[index]?.[0] || "";
        if (!rowHtml.includes(`href="${brand.url}"`)) errors.push(`${rel}: missing brand ${brand.url}`);
        const cells = [...rowHtml.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((cell) => visibleText(cell[1]).trim());
        const expected = [
          brand.name,
          formatNumber(brand.lineCount),
          formatNumber(brand.rowCount),
          brand.medianText,
          brand.spanText,
          brand.shareText,
        ];
        expected.forEach((value, cell) => {
          if (cells[cell] !== value) errors.push(`${rel}: ${brand.slug} cell ${cell} ${cells[cell]} != ${value}`);
        });
      });
    }
    const temperatureStart = html.indexOf(`id="${TEMPERATURE_GRADES_ID}"`);
    if (temperatureStart < 0) errors.push(`${rel}: missing #${TEMPERATURE_GRADES_ID}`);
    else {
      const temperatureNext = html.indexOf("<h2", temperatureStart + 1);
      const temperatureSection = html.slice(temperatureStart, temperatureNext === -1 ? html.length : temperatureNext);
      const temperatureText = visibleText(temperatureSection);
      const temperatureBanned = temperatureText.match(BANNED_TEMPERATURE_WORD);
      if (temperatureBanned) errors.push(`${rel}: banned word ${temperatureBanned[1]}`);
      if (!temperatureText.includes(temperatureRetrievedLabel())) errors.push(`${rel}: missing temperature eCFR date`);
      if (!temperatureSection.includes(ECFR_TEMPERATURE_URL)) errors.push(`${rel}: missing temperature eCFR URL`);
      if (!temperatureText.includes(GRADE_C_STANDARD_QUOTE)) errors.push(`${rel}: missing Standard No. 109 sentence`);
      if (!temperatureText.includes(TEST_WHEEL_QUOTE)) errors.push(`${rel}: missing test-wheel quote`);
      if (!temperatureText.includes(SPEED_STAGE_QUOTE)) errors.push(`${rel}: missing speed-stage quote`);
      if (temperatureText.includes("Federal Motor Vehicle Safety Standard")) {
        errors.push(`${rel}: temperature quote inserts Vehicle`);
      }
      if (/Standard No\. 139|FMVSS\s*139|571\.139/.test(temperatureText)) {
        errors.push(`${rel}: temperature section names Standard No. 139`);
      }
      for (const href of [
        "/guides/traction-grades/",
        "/guides/treadwear-numbers/",
        TREADWEAR_VS_TRACTION_PATH,
        RATINGS_PATH,
        METHODOLOGY_PATH,
        KNOWN_ERRORS_INVALID_HREF,
      ]) {
        if (!temperatureSection.includes(`href="${href}"`)) errors.push(`${rel}: temperature section missing ${href}`);
      }
      const temperatureReport = temperatureGradesReport(catalog);
      const tables = [...temperatureSection.matchAll(/<table\b[\s\S]*?<\/table>/g)];
      const captionOf = (table) => visibleText(table.match(/<caption\b[^>]*>([\s\S]*?)<\/caption>/)?.[1] || "");
      const distribution = tables.find((table) => captionOf(table[0]).startsWith("Temperature grades in the NHTSA UTQG file"));
      if (!distribution) errors.push(`${rel}: missing temperature distribution table`);
      else {
        const bodyRows = [...distribution[0].matchAll(/<tr\b[\s\S]*?<\/tr>/g)].slice(1);
        if (bodyRows.length !== temperatureReport.grades.length) {
          errors.push(`${rel}: ${bodyRows.length} temperature grade rows`);
        }
        temperatureReport.grades.forEach((grade, index) => {
          const cells = [...(bodyRows[index]?.[0] || "").matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((cell) =>
            visibleText(cell[1]).trim(),
          );
          const expected = [grade.label, formatNumber(grade.rows), temperatureShare(temperatureReport, grade), formatNumber(grade.lines)];
          expected.forEach((value, cell) => {
            if (cells[cell] !== value) errors.push(`${rel}: temperature ${grade.id} cell ${cell} ${cells[cell]} != ${value}`);
          });
        });
      }
      const cTable = tables.find((table) => captionOf(table[0]).includes("at least one temperature C"));
      const cRows = cTable ? [...cTable[0].matchAll(/<tr\b[\s\S]*?<\/tr>/g)].slice(1) : [];
      if (temperatureReport.cLines.length && cRows.length !== temperatureReport.cLines.length) {
        errors.push(`${rel}: ${cRows.length} temperature C lines`);
      }
      temperatureReport.cLines.forEach((line, index) => {
        const rowHtml = cRows[index]?.[0] || "";
        if (!rowHtml.includes(`href="${line.url}"`)) errors.push(`${rel}: missing temperature C line ${line.url}`);
        if (!visibleText(rowHtml).includes(formatNumber(line.cRows))) {
          errors.push(`${rel}: temperature C count for ${line.url}`);
        }
        const otherText = visibleText(rowHtml).replace(/\s+,/g, ",");
        if (!otherText.includes(line.otherText)) errors.push(`${rel}: other temperatures for ${line.url}`);
      });
      for (const row of temperatureReport.invalidRows) {
        if (!temperatureSection.includes(`"${row.value}"`) && !temperatureText.includes(`"${row.value}"`)) {
          errors.push(`${rel}: invalid temperature ${row.value} is not quoted`);
        }
        if (row.url && !temperatureSection.includes(`href="${row.url}"`)) {
          errors.push(`${rel}: missing invalid temperature line ${row.url}`);
        }
      }
    }
  }
  if (path === DOT_GUIDE_PATH) {
    const report = oldToNewReport(catalog.plants);
    const start = html.indexOf(`id="${OLD_TO_NEW_ID}"`);
    if (start < 0) errors.push(`${rel}: missing #${OLD_TO_NEW_ID}`);
    else {
      const section = html.slice(start, html.indexOf("<h2", start));
      const text = visibleText(section);
      const banned = text.match(BANNED_DOT_WORD);
      if (banned) errors.push(`${rel}: banned word ${banned[0]}`);
      if (!text.includes(FR_PREFIX_QUOTE)) errors.push(`${rel}: missing plant-code prefix quote`);
      if (!text.includes(FR_PREFIX_NOTE)) errors.push(`${rel}: missing footnote 2`);
      if (!section.includes(FR_TIN_URL)) errors.push(`${rel}: missing Federal Register link`);
      if (!section.includes(ECFR_TIN_URL)) errors.push(`${rel}: missing eCFR link`);
      if (!section.includes(`href="${METHODOLOGY_CAVEAT_HREF}"`)) errors.push(`${rel}: missing methodology link`);
      const body = section.match(/<tbody>([\s\S]*?)<\/tbody>/);
      const bodyRows = body ? [...body[1].matchAll(/<tr\b/g)] : [];
      if (bodyRows.length !== report.count) errors.push(`${rel}: ${bodyRows.length} mapping rows`);
      for (const row of report.rows) {
        if (!section.includes(`href="${row.url}"`)) errors.push(`${rel}: missing ${row.url}`);
        if (!section.includes(`>${row.oldCode}<`)) errors.push(`${rel}: missing former code ${row.oldCode}`);
      }
    }
  }
  if (path === RECALLS_PATH) {
    const main = html.match(/<main\b[^>]*>([\s\S]*)<\/main>/);
    const authored = (main ? main[1] : html)
      .replace(/<p\b[^>]*\bdata-source-names\b[^>]*>[\s\S]*?<\/p>/gi, " ")
      .replace(/<tbody\b[\s\S]*?<\/tbody>/gi, " ");
    const text = visibleText(authored);
    const banned = text.match(BANNED_RECALL_ADVICE);
    if (banned) errors.push(`${rel}: banned advice ${banned[1]}`);
    if (!text.includes(TIN_LIMIT)) errors.push(`${rel}: missing TIN limit`);
    if (/this list is authoritative/i.test(text)) errors.push(`${rel}: claims the list is authoritative`);
    if (!html.includes(USTMA_RECALL_LOOKUP_URL)) errors.push(`${rel}: missing USTMA lookup link`);
    if (!html.includes(NHTSA_RECALLS_URL)) errors.push(`${rel}: missing NHTSA recalls link`);
    if (!html.includes('href="/decoder/"')) errors.push(`${rel}: missing decoder link`);
  }
  const gradeLine = linesByPath.get(path);
  if (gradeLine && !refresh) {
    const expected = lineSizeVariance(gradeLine).show;
    const present = html.includes(gradeVariesId);
    if (present !== expected) errors.push(`${rel}: grade-varies note is ${present ? "shown" : "hidden"}`);
  }
  if (!refresh && rel !== "/404.html" && html.includes('content="noindex"')) errors.push(`${rel}: unexpected noindex`);
  if (rel === "/404.html" && !html.includes('content="noindex"')) errors.push("404 should be noindex");
  if (rel === "/404.html" && refresh) errors.push("404 should not refresh");
  for (const match of html.matchAll(/<script\b([^>]*)>/gi)) {
    const src = match[1].match(/\bsrc\s*=\s*"([^"]*)"/i);
    if (!src) continue;
    const value = src[1];
    if (/^(?:https?:)?\/\//i.test(value) && !value.startsWith(site)) {
      errors.push(`${rel}: third-party script ${value}`);
    }
  }
  if (/<(?:script|img|iframe|noscript)\b[^>]*(?:awin|astroai)/i.test(html)) {
    errors.push(`${rel}: third-party AstroAI or Awin tag`);
  }
  checkGearPage(path, rel, html);
}

let reported = 0;
for (const file of files) {
  const report = await validator.validateFile(file);
  if (report.valid) continue;
  for (const result of report.results) {
    for (const message of result.messages) {
      if (message.severity < 2) continue;
      reported += 1;
      if (reported <= 30) errors.push(`${file.slice(dist.length)}:${message.line} ${message.ruleId} ${message.message}`);
    }
  }
}

if (errors.length) {
  console.error(errors.slice(0, 40).join("\n"));
  console.error(`${errors.length} HTML problems`);
  process.exit(1);
}
console.log(`HTML OK across ${files.length} files.`);
