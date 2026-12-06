/**
 * ChromaVectorGateway Adapter - Interface Adapters Layer
 * Implements IVectorStore on Chroma, reusing the PatchedChroma store and the
 * batched, retried embedding from vector.ts.
 */

import type { Document } from "@langchain/core/documents";
import type { EmbeddingsInterface } from "@langchain/core/embeddings";
import type { ChromaLibArgs } from "@langchain/community/vectorstores/chroma";
import type { IVectorStore, SearchOptions } from '../../application/ports/vector-store.js';
import type { IEmbeddings } from '../../application/ports/embeddings.js';
import type { ILogger } from '../../application/ports/logger.js';
import type { IConfiguration } from '../../application/ports/configuration.js';
import { PatchedChroma, addDocumentsInBatches } from '../../vector.js';

interface ChromaSettings {
  url: string;
  tenant: string;
  database: string;
}

const DEFAULT_LIMIT = 5;

export class ChromaVectorGateway implements IVectorStore {
  private stores = new Map<string, PatchedChroma>();
  private readonly chroma: ChromaSettings;
  private readonly langchainEmbeddings: EmbeddingsInterface;

  constructor(
    embeddings: IEmbeddings,
    configuration: IConfiguration,
    private logger: ILogger
  ) {
    this.chroma = configuration.get("chroma");
    this.langchainEmbeddings = {
      embedQuery: (text) => embeddings.embedText(text),
      embedDocuments: (texts) => embeddings.embedTexts(texts),
    };
  }

  async search(query: string, options?: SearchOptions): Promise<Document[]> {
    const embedding = await this.langchainEmbeddings.embedQuery(query);
    return this.searchByEmbedding(embedding, options);
  }

  /**
   * Queries each collection for the top `limit` chunks, then keeps the overall
   * top `limit` by distance (lower is closer).
   */
  async searchByEmbedding(embedding: number[], options?: SearchOptions): Promise<Document[]> {
    const limit = options?.limit ?? DEFAULT_LIMIT;
    const names = options?.collectionNames?.length
      ? options.collectionNames
      : await this.listCollections();

    this.logger.debug("Searching vector store", { collections: names.length, limit });

    const perCollection = await Promise.all(
      names.map(async (name) => {
        const results = await this.store(name).similaritySearchVectorWithScore(embedding, limit);
        return results.map(([doc, distance]) => ({
          doc: { ...doc, metadata: { ...doc.metadata, collection: name } } as Document,
          distance,
        }));
      })
    );

    return perCollection
      .flat()
      .sort((a, b) => a.distance - b.distance)
      .slice(0, limit)
      .map(({ doc }) => doc);
  }

  async addDocuments(documents: Document[], collectionName: string): Promise<void> {
    this.logger.debug("Adding documents to collection", {
      collectionName,
      documentCount: documents.length,
    });
    await addDocumentsInBatches(this.store(collectionName), documents);
  }

  async deleteDocuments(documentIds: string[], collectionName: string): Promise<void> {
    if (!(await this.collectionExists(collectionName))) return;
    const collection = await this.store(collectionName).ensureCollection();
    await collection.delete({ ids: documentIds });
  }

  async listCollections(): Promise<string[]> {
    const response = await fetch(this.collectionsUrl());
    if (!response.ok) {
      throw new Error(`Failed to list collections: ${response.status} ${response.statusText}`);
    }
    const collections = (await response.json()) as { name: string }[];
    return collections.map((c) => c.name).sort();
  }

  async deleteCollection(collectionName: string): Promise<void> {
    const response = await fetch(`${this.collectionsUrl()}/${encodeURIComponent(collectionName)}`, {
      method: "DELETE",
    });
    if (!response.ok && response.status !== 404) {
      throw new Error(`Failed to delete collection ${collectionName}: ${response.status} ${response.statusText}`);
    }
    this.stores.delete(collectionName);
  }

  /** 0 when the collection does not exist (checked first: ensureCollection would create it). */
  async getCollectionSize(collectionName: string): Promise<number> {
    if (!(await this.collectionExists(collectionName))) return 0;
    const collection = await this.store(collectionName).ensureCollection();
    return collection.count();
  }

  async collectionExists(collectionName: string): Promise<boolean> {
    return (await this.listCollections()).includes(collectionName);
  }

  private store(collectionName: string): PatchedChroma {
    let store = this.stores.get(collectionName);
    if (!store) {
      const args: ChromaLibArgs = { ...this.chroma, collectionName };
      store = new PatchedChroma(this.langchainEmbeddings, args);
      this.stores.set(collectionName, store);
    }
    return store;
  }

  private collectionsUrl(): string {
    const { url, tenant, database } = this.chroma;
    return `${url}/api/v2/tenants/${encodeURIComponent(tenant)}/databases/${encodeURIComponent(database)}/collections`;
  }
}
