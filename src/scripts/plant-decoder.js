import { packedBrandLinks } from "virtual:brand-plant-links";
import { packedPlantCodes } from "virtual:decoder-plant-codes";
import { plantsIndexFromPacked } from "../lib/decoder-plants.js";
import { candidateAgeCopy, purchaseNote } from "../lib/dot-age.js";
import { decoderPath, plantMatchParts, samePlantHref } from "../lib/dot-reading.js";
import { formatUtcDate, formatUtcDay } from "../lib/format.js";
import { plantQueryResult, unpackBrandLinks } from "../lib/plant-query.js";
import { decodeTin } from "../lib/tin.js";
import { renderPlantLookup } from "./plant-lookup-view.js";

const brandLinks = unpackBrandLinks(packedBrandLinks);

const plants = plantsIndexFromPacked(packedPlantCodes);

function paragraph(text) {
  const p = document.createElement("p");
  p.textContent = text;
  return p;
}

function renderMatch(part) {
  const p = document.createElement("p");
  if (part.text) {
    p.textContent = part.text;
    return p;
  }
  p.append(document.createTextNode(part.before || ""));
  const href = samePlantHref(part.href, part.code);
  const code = document.createElement("span");
  code.className = "code";
  code.textContent = part.code;
  if (href) {
    const link = document.createElement("a");
    link.href = href;
    link.append(code);
    p.append(link);
  } else {
    p.append(code);
  }
  p.append(document.createTextNode(part.after || ""));
  return p;
}

export function initPlantDecoder(root) {
  const pageCode = root.dataset.plantCode || "";
  const form = root.querySelector("form");
  const input = form.elements.namedItem("tin");
  const triangleInput = form.elements.namedItem("triangle");
  const purchaseInput = root.querySelector("[data-purchased]");
  const output = root.querySelector("[data-output]");
  const full = root.querySelector("[data-full-decoder]");
  const baseHref = full?.getAttribute("href") || decoderPath(pageCode);

  function render(value) {
    const now = new Date();
    const triangle = Boolean(triangleInput?.checked);
    const purchase = purchaseInput ? purchaseInput.value : "";
    const read = plantQueryResult(value, plants, brandLinks, root.dataset.verified || "");
    if (read.mode !== "tin") {
      output.replaceChildren();
      if (full) full.href = String(value || "").trim() ? decoderPath(value, { triangle }) : baseHref;
      renderPlantLookup(output, read);
      return;
    }
    const result = decodeTin(read.text, plants, now, { triangle });
    output.replaceChildren();
    if (full) full.href = String(value || "").trim() ? decoderPath(value, { triangle }) : baseHref;
    if (!result.normalized) {
      for (const note of result.notes) {
        if (note.level === "error") output.append(paragraph(note.text));
      }
      return;
    }
    const symbols = document.createElement("p");
    symbols.append(document.createTextNode("Symbols used: "));
    const code = document.createElement("span");
    code.className = "code";
    code.textContent = result.normalized;
    symbols.append(code);
    output.append(symbols);
    if (result.alternativeReadings) {
      const note = result.notes.find((item) => item.alternativeReadings);
      if (note) output.append(paragraph(note.text));
    }
    for (const part of plantMatchParts(result, pageCode)) output.append(renderMatch(part));
    if (!result.date) output.append(paragraph("No manufacture week was read."));
    else {
      for (const candidate of result.date.candidates) {
        for (const sentence of candidateAgeCopy(candidate, now, purchase, formatUtcDay, formatUtcDate)) {
          output.append(paragraph(sentence));
        }
      }
    }
    const invalidPurchase = purchaseNote(purchase);
    if (invalidPurchase) output.append(paragraph(invalidPurchase));
    for (const note of result.notes) {
      if (note.level === "error") output.append(paragraph(note.text));
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    render(input.value);
  });
  if (purchaseInput) {
    purchaseInput.addEventListener("change", () => {
      if (String(input.value || "").trim()) render(input.value);
    });
  }
  for (const button of root.querySelectorAll("[data-example]")) {
    button.addEventListener("click", () => {
      input.value = button.dataset.example;
      if (triangleInput) triangleInput.checked = false;
      render(input.value);
    });
  }
}
