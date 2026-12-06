/**
 * IngestDocumentsUseCase - Application Layer
 * Use case for ingesting documents into the vector store
 */

import type { IDocumentLoader } from '../../application/ports/document-loader.js';
import type { IVectorStore } from '../../application/ports/vector-store.js';
import type { ILogger } from '../../application/ports/logger.js';
import { IngestRequest } from '../../application/dto/ingest-request.js';
import { IngestResponse } from '../../application/dto/ingest-response.js';
import { DocumentIngestionPolicy } from '../../domain/domain-services/document-ingestion-policy.js';
import { MultiTenancyPolicy } from '../../domain/domain-services/multi-tenancy-policy.js';

export class IngestDocumentsUseCase {
  private documentIngestionPolicy = new DocumentIngestionPolicy();
  private multiTenancyPolicy = new MultiTenancyPolicy();

  constructor(
    private documentLoader: IDocumentLoader,
    private vectorStore: IVectorStore,
    private logger: ILogger
  ) {}

  async execute(request: IngestRequest): Promise<IngestResponse> {
    const startTime = Date.now();

    try {
      // Validate request
      const validation = request.validate();
      if (!validation.valid) {
        throw new Error(`Validation failed: ${validation.errors.join(", ")}`);
      }

      // Validate file type is supported
      if (!this.documentLoader.isSupported(request.filePath)) {
        throw new Error(
          `File type not supported. Supported types: ${this.documentLoader.getSupportedFileTypes().join(", ")}`
        );
      }

      this.logger.debug("Ingesting documents", {
        filePath: request.filePath,
        clientId: request.clientId,
      });

      const collectionName =
        request.collectionName ??
        this.multiTenancyPolicy.generateCollectionName(request.filePath, request.clientId);

      // Re-ingesting would duplicate every chunk: an existing collection is kept as is
      const existingCount = await this.vectorStore.getCollectionSize(collectionName);
      if (existingCount > 0) {
        this.logger.info("Collection already populated — skipping ingestion", {
          collectionName,
          documentCount: existingCount,
        });
        return new IngestResponse(collectionName, 0, Date.now() - startTime, request.clientId);
      }

      const documents = await this.documentLoader.load(request.filePath);

      if (documents.length === 0) {
        throw new Error("No documents extracted from file");
      }

      // Add metadata to documents
      const enhancedDocuments = documents.map((doc) => ({
        ...doc,
        metadata: {
          ...doc.metadata,
          // Chroma rejects undefined metadata values
          ...(request.clientId ? { clientId: request.clientId } : {}),
          sourceFile: request.filePath,
          ingestedAt: new Date().toISOString(),
        },
      }));

      // Add to vector store
      await this.vectorStore.addDocuments(enhancedDocuments, collectionName);

      const ingestTime = Date.now() - startTime;

      this.logger.info("Documents ingested successfully", {
        collectionName,
        documentCount: documents.length,
        ingestTime,
      });

      return new IngestResponse(
        collectionName,
        documents.length,
        ingestTime,
        request.clientId,
        documents.length,
        0
      );
    } catch (error) {
      const ingestTime = Date.now() - startTime;
      this.logger.error("Failed to ingest documents", error as Error, {
        filePath: request.filePath,
        clientId: request.clientId,
        ingestTime,
      });
      throw error;
    }
  }
}
