import { nameKey } from "./normalize.js";

/**
 * Line names the known-errors page counts when NHTSA stores them under more
 * than one brand. Brand pages use the same list for the brand data issues
 * note. A caller omits a name that is not in the ratings file.
 *
 * absentBrand is set only for a brand the known-errors page already names
 * when the line is missing there. It is not a statement of who makes the tire.
 */
export const WATCHED_LINES = [
  { id: "advan-a048", key: nameKey("ADVAN A048"), absentBrand: "Yokohama" },
  { id: "p-zero-rosso", key: nameKey("P ZERO ROSSO") },
  { id: "mach-4-r302", key: nameKey("Mach 4 R302") },
  { id: "strada-i", key: nameKey("Strada I") },
];
