/**
 * Chroma collection naming: `{clientId}_{fileType}_{fileName}`, or
 * `{fileType}_{fileName}` without a client. dactil-answers finds a client's
 * documents by this prefix, so the format must not change.
 */
import path from "path";
import { detectFileType, KNOWN_FILE_TYPES } from "../loaders/document-loader.js";
import { repairMojibake } from "./text.js";

const CHROMA_NAME_LIMIT = 63;

/**
 * Lowercase, accent-free, `[a-z0-9_]` only. Mojibake is repaired and diacritics
 * stripped first, so "Guía" becomes "guia" whether the filename arrives NFC, NFD
 * (macOS) or double-encoded. Before, each broken accent became extra "_"
 * ("gui__a_exies", DF-15b).
 */
export function sanitizeName(name: string): string {
  return repairMojibake(name)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_");
}

/**
 * Collection name for a file. The clientId keeps its casing (Firestore ids are
 * case-sensitive); only characters Chroma rejects become "_".
 */
export function collectionNameFor(filePath: string, clientId?: string): string {
  const fileType = detectFileType(filePath);
  const fileName = path.basename(filePath, path.extname(filePath));
  const suffix = sanitizeName(`${fileType}_${fileName}`);
  const prefix = clientId ? clientId.replace(/[^a-zA-Z0-9_]/g, "_") : null;
  return (prefix ? `${prefix}_${suffix}` : suffix).substring(0, CHROMA_NAME_LIMIT);
}

/**
 * The clientId prefix of a collection name, or null when the name starts
 * directly with a known file type.
 */
export function extractClientId(collectionName: string): string | null {
  for (const fileType of KNOWN_FILE_TYPES) {
    if (collectionName.startsWith(`${fileType}_`)) {
      return null;
    }
    const idx = collectionName.indexOf(`_${fileType}_`);
    if (idx > 0) {
      return collectionName.substring(0, idx);
    }
  }
  return null;
}

/** Collections in `allCollections` that belong to `clientId`. */
export function getCollectionsByClientId(clientId: string, allCollections: string[]): string[] {
  return allCollections.filter((name) => extractClientId(name) === clientId);
}
