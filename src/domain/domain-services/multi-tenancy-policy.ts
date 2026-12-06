/**
 * MultiTenancyPolicy Domain Service
 * Each client's files live in their own collections, named
 * `{clientId}_{fileType}_{fileName}`; dactil-answers relies on that prefix.
 */
import {
  collectionNameFor,
  extractClientId,
} from "../../utils/collection-name.js";

export class MultiTenancyPolicy {
  generateCollectionName(filePath: string, clientId?: string): string {
    return collectionNameFor(filePath, clientId);
  }

  extractClientId(collectionName: string): string | null {
    return extractClientId(collectionName);
  }

  belongsToClient(collectionName: string, clientId: string): boolean {
    return this.extractClientId(collectionName) === clientId;
  }

  isAccessAllowed(collectionName: string, requestingClientId: string): boolean {
    return this.belongsToClient(collectionName, requestingClientId);
  }
}
