/**
 * OllamaEmbeddingsGateway Adapter - Interface Adapters Layer
 * Implements IEmbeddings using Ollama
 */

import { OllamaEmbeddings } from "@langchain/ollama";
import type { IEmbeddings } from '../../application/ports/embeddings.js';
import type { ILogger } from '../../application/ports/logger.js';
import type { IConfiguration } from '../../application/ports/configuration.js';

export class OllamaEmbeddingsGateway implements IEmbeddings {
  private embeddings: OllamaEmbeddings;
  private readonly baseUrl: string;
  private readonly model: string;
  // Known after the first embedding (bge-m3: 1024)
  private embeddingDimension = 0;

  /**
   * Uses the configured embedding model (OLLAMA_EMBEDDING_MODEL, default bge-m3).
   * It must match the model the existing Chroma collections were built with.
   */
  constructor(
    configuration: IConfiguration,
    private logger: ILogger
  ) {
    ({ baseUrl: this.baseUrl, model: this.model } = configuration.get("embeddings"));

    this.embeddings = new OllamaEmbeddings({ baseUrl: this.baseUrl, model: this.model });

    this.logger.debug("OllamaEmbeddingsGateway initialized", {
      baseUrl: this.baseUrl,
      model: this.model,
    });
  }

  async embedText(text: string): Promise<number[]> {
    try {
      this.logger.debug("Embedding text", {
        textLength: text.length,
      });

      const result = await this.embeddings.embedQuery(text);
      this.embeddingDimension = result.length;
      return result;
    } catch (error) {
      this.logger.error("Error embedding text", error as Error);
      throw error;
    }
  }

  async embedTexts(texts: string[]): Promise<number[][]> {
    try {
      this.logger.debug("Embedding multiple texts", {
        count: texts.length,
      });

      const results = await this.embeddings.embedDocuments(texts);
      if (results.length > 0) this.embeddingDimension = results[0].length;
      return results;
    } catch (error) {
      this.logger.error("Error embedding texts", error as Error);
      throw error;
    }
  }

  getEmbeddingDimension(): number {
    return this.embeddingDimension;
  }

  getModelInfo(): Record<string, any> {
    return {
      type: "ollama",
      model: this.model,
      dimension: this.embeddingDimension,
      baseUrl: this.baseUrl,
    };
  }

  similarity(embedding1: number[], embedding2: number[]): number {
    // Cosine similarity
    if (embedding1.length !== embedding2.length) {
      throw new Error("Embedding vectors must have the same length");
    }

    let dotProduct = 0;
    let magnitude1 = 0;
    let magnitude2 = 0;

    for (let i = 0; i < embedding1.length; i++) {
      dotProduct += embedding1[i] * embedding2[i];
      magnitude1 += embedding1[i] * embedding1[i];
      magnitude2 += embedding2[i] * embedding2[i];
    }

    magnitude1 = Math.sqrt(magnitude1);
    magnitude2 = Math.sqrt(magnitude2);

    if (magnitude1 === 0 || magnitude2 === 0) {
      return 0;
    }

    return dotProduct / (magnitude1 * magnitude2);
  }
}
