import { catalog } from "./catalog.js";
import { formatVerified } from "./format.js";
import { brandKey } from "./normalize.js";
import { formatNameList } from "./recalls.js";
import { WATCHED_LINES } from "./watched-lines.js";

/**
 * Brand data issues for the line names in watched-lines.js, the same list
 * the known-errors page counts.
 *
 * A watched line name is an issue when at least two brands that store it
 * are neighbors in catalog brand order, which is the A–Z index order.
 * A brand that stores the line joins that group when at most one brand
 * sits between it and the group (LISTED_INDEX_GAP). A wider gap does not
 * join. The group counts only when it also contains a true neighbor pair.
 * Brands in the group are the listed brands: NHTSA stored the line under
 * those brand strings.
 *
 * A name-match brand is separate, and only when a listed group exists:
 * - a brand that stores the same line name and is outside every listed
 *   group, or
 * - the absent brand named on that watched line, when that brand page
 *   exists, the line is not stored there, and another line on that brand
 *   shares a whole-word letter token of NAME_TOKEN_MIN or more.
 * The note says the line name matches that brand's line name in this file.
 * It does not name a maker.
 */

export const BRAND_DATA_ISSUES_ID = "brand-data-issues";
export const LISTED_INDEX_GAP = 2;
export const NAME_TOKEN_MIN = 4;

export const BRAND_DATA_ISSUES_HREF = "/methodology/known-errors/#repeated-names";
export const BRAND_DATA_ISSUES_HEADING = "Brand data issues";
export const BRAND_DATA_ISSUES_INTRO_BEFORE = "These line names are the ones the";
export const BRAND_DATA_ISSUES_INTRO_LINK = "known-errors page";
export const BRAND_DATA_ISSUES_INTRO_AFTER = "watches. A row stays under the brand string NHTSA stored.";
export const LISTS_LINE_LEAD = "NHTSA lists this line under";
export const NAME_MATCH_LEAD = "the line name matches";
export const PRODUCT_NAME_WORD = "product name";
export const IN_THIS_FILE = "in this file";
export const DOES_NOT_STORE = "NHTSA does not store";
export const NO_MAKER = "This note does not name a maker.";

function letterTokens(lineName) {
  return [...String(lineName).matchAll(/[A-Za-z]{4,}/g)]
    .map((match) => match[0])
    .filter((token) => token.length >= NAME_TOKEN_MIN);
}

function hasWholeWord(lineName, token) {
  return new RegExp(`(?:^|[^A-Za-z])${token}(?:[^A-Za-z]|$)`, "i").test(lineName);
}

function mostCommonLine(lines) {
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

function listedGroups(items) {
  const groups = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last && item.index - last.at(-1).index <= LISTED_INDEX_GAP) last.push(item);
    else groups.push([item]);
  }
  return groups.filter((group) => group.some((item, index) => index > 0 && item.index - group[index - 1].index === 1));
}

function strictRuns(items) {
  const runs = [];
  for (const item of items) {
    const last = runs.at(-1);
    if (last && item.index === last.at(-1).index + 1) last.push(item);
    else runs.push([item]);
  }
  return runs;
}

function adjacencySentence(nameRuns) {
  const long = nameRuns.filter((run) => run.length > 1);
  if (!long.length) return "";
  if (nameRuns.length === 1) return "Those brand strings are next to one another in this site's brand index.";
  return long.map((run) => `${formatNameList(run)} are next to one another in this site's brand index.`).join(" ");
}

function tokenMatch(lines, watchedLineName) {
  const tokens = letterTokens(watchedLineName);
  let best = null;
  for (const line of lines) {
    const shared = tokens.filter((token) => hasWholeWord(line.line, token));
    if (!shared.length) continue;
    const token = [...shared].sort((a, b) => b.length - a.length || a.localeCompare(b, "en"))[0];
    const candidate = { token, line, rows: line.rows.length };
    if (
      !best ||
      candidate.token.length > best.token.length ||
      (candidate.token.length === best.token.length && candidate.rows > best.rows) ||
      (candidate.token.length === best.token.length &&
        candidate.rows === best.rows &&
        candidate.line.line.localeCompare(best.line.line, "en") < 0)
    ) {
      best = candidate;
    }
  }
  return best;
}

function brandAnchor(brand) {
  return `${brand.url}#${BRAND_DATA_ISSUES_ID}`;
}

function captionFor(brand, verifiedAt) {
  const when = formatVerified(verifiedAt);
  return `Brand data issues for ${brand.name}. Neighboring names are this site's brand index order. The note does not name a maker. NHTSA's UTQG file was verified ${when} (UTC).`;
}

/**
 * @param {object} sourceCatalog
 * @returns {{ bySlug: Map<string, object>, issues: object[] }}
 */
export function buildBrandDataIssues(sourceCatalog) {
  const ordered = sourceCatalog.brands;
  const indexBySlug = new Map(ordered.map((brand, index) => [brand.slug, index]));
  const brandBySlug = new Map(ordered.map((brand) => [brand.slug, brand]));
  const byLineKey = new Map();
  const linesBySlug = new Map();
  for (const line of sourceCatalog.lines) {
    if (!byLineKey.has(line.lineKey)) byLineKey.set(line.lineKey, []);
    byLineKey.get(line.lineKey).push(line);
    if (!linesBySlug.has(line.brandSlug)) linesBySlug.set(line.brandSlug, []);
    linesBySlug.get(line.brandSlug).push(line);
  }

  const issues = [];
  for (const watched of WATCHED_LINES) {
    const lines = byLineKey.get(watched.key) || [];
    const holders = lines
      .map((line) => ({
        line,
        brand: brandBySlug.get(line.brandSlug),
        index: indexBySlug.get(line.brandSlug),
      }))
      .filter((item) => item.brand && item.index != null)
      .sort((a, b) => a.index - b.index);
    const groups = listedGroups(holders);
    if (!groups.length) continue;
    const listed = groups.flat();
    const listedSlugs = new Set(listed.map((item) => item.brand.slug));
    const lineName = mostCommonLine(lines);
    const matches = [];
    for (const item of holders) {
      if (listedSlugs.has(item.brand.slug)) continue;
      matches.push({ brand: item.brand, line: item.line, token: "" });
    }
    if (watched.absentBrand) {
      const wanted = brandKey(watched.absentBrand);
      const absent = ordered.find((brand) => brandKey(brand.name) === wanted);
      const present = holders.some((item) => absent && item.brand.slug === absent.slug);
      if (absent && !present && !listedSlugs.has(absent.slug)) {
        const found = tokenMatch(linesBySlug.get(absent.slug) || [], lineName);
        if (found) matches.push({ brand: absent, line: found.line, token: found.token });
      }
    }
    matches.sort((a, b) => Number(Boolean(a.token)) - Number(Boolean(b.token)) || a.brand.name.localeCompare(b.brand.name, "en"));
    const runs = strictRuns(listed).map((run) => run.map((item) => item.brand.name));
    issues.push({
      id: watched.id,
      lineName,
      listed,
      matches,
      adjacency: adjacencySentence(runs),
    });
  }

  const bySlug = new Map();
  const verifiedAt = sourceCatalog.meta?.verifiedAt || "";
  function ensure(brand) {
    if (!bySlug.has(brand.slug)) {
      bySlug.set(brand.slug, {
        slug: brand.slug,
        name: brand.name,
        caption: captionFor(brand, verifiedAt),
        issues: [],
      });
    }
    return bySlug.get(brand.slug);
  }

  for (const issue of issues) {
    const listedLinks = issue.listed.map((item) => ({ href: brandAnchor(item.brand), label: item.brand.name }));
    const matches = issue.matches.map((item) => ({
      brand: item.brand.name,
      brandHref: brandAnchor(item.brand),
      line: item.line.line,
      lineHref: item.line.url,
      token: item.token,
    }));
    const view = {
      id: issue.id,
      lineName: issue.lineName,
      listedLinks,
      matches,
      adjacency: issue.adjacency,
    };
    for (const item of issue.listed) {
      const page = ensure(item.brand);
      page.issues.push({
        ...view,
        lineHref: item.line.url,
        rowsHere: item.line.rows.length,
      });
    }
    for (const item of issue.matches) {
      const page = ensure(item.brand);
      const ownLine = item.token ? null : item.line;
      page.issues.push({
        ...view,
        lineHref: ownLine ? ownLine.url : "",
        rowsHere: ownLine ? ownLine.rows.length : 0,
      });
    }
  }

  for (const page of bySlug.values()) {
    page.issues.sort((a, b) => a.lineName.localeCompare(b.lineName, "en") || a.id.localeCompare(b.id));
  }

  return { bySlug, issues };
}

const cache = new WeakMap();

export function brandDataIssuesFor(sourceCatalog, slug) {
  let model = cache.get(sourceCatalog);
  if (!model) {
    model = buildBrandDataIssues(sourceCatalog);
    cache.set(sourceCatalog, model);
  }
  return model.bySlug.get(slug) || null;
}

export function matchPhrase(match) {
  const token = match.token ? `, which shares the name ${match.token}` : "";
  return `${match.brand}'s ${PRODUCT_NAME_WORD} ${match.line} ${IN_THIS_FILE}${token}`;
}

function joinMatches(matches) {
  return matches
    .map((match, index) => {
      const separator = index === 0 ? "" : index === matches.length - 1 ? " and " : ", ";
      return `${separator}${matchPhrase(match)}`;
    })
    .join("");
}

export function absentSentence(issue, match) {
  if (!match.token) return "";
  return `${DOES_NOT_STORE} ${issue.lineName} under ${match.brand}.`;
}

export function brandDataIssueText(model) {
  if (!model) return "";
  const parts = [
    BRAND_DATA_ISSUES_HEADING,
    model.caption,
    `${BRAND_DATA_ISSUES_INTRO_BEFORE} ${BRAND_DATA_ISSUES_INTRO_LINK} ${BRAND_DATA_ISSUES_INTRO_AFTER}`,
  ];
  for (const issue of model.issues) {
    const listed = formatNameList(issue.listedLinks.map((item) => item.label));
    parts.push(issue.lineName, String(issue.rowsHere));
    if (issue.matches.length) {
      parts.push(`${LISTS_LINE_LEAD} ${listed}; ${NAME_MATCH_LEAD} ${joinMatches(issue.matches)}`);
    } else {
      parts.push(`${LISTS_LINE_LEAD} ${listed}`);
    }
    for (const match of issue.matches) {
      const absent = absentSentence(issue, match);
      if (absent) parts.push(absent);
    }
    if (issue.adjacency) parts.push(issue.adjacency);
    parts.push(NO_MAKER);
  }
  return parts.filter(Boolean).join("\n");
}

export const committedBrandDataIssues = buildBrandDataIssues(catalog);
