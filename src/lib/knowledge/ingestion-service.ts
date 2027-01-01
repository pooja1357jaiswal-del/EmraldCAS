import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  generateEmbeddings,
  getKnowledgeAIConfigStatus,
} from "./ai-provider";
import { recordKnowledgeAuditLog } from "./audit";
import {
  chunkText,
  cleanExtractedText,
  extractDocumentText,
  getFileExtension,
  runMalwareScanIfConfigured,
  validateUploadFile,
  type SupportedExtension,
} from "./file-parser";

export interface IngestionSettings {
  chunkSize: number;
  chunkOverlap: number;
  maxFileSizeMb: number;
  embeddingDimensions: number;
  embeddingModel: string;
  maxRetrievalChunks: number;
  similarityThreshold: number;
}

export async function loadOrganizationKnowledgeSettings(
  supabase: SupabaseClient,
  organizationId: string,
): Promise<IngestionSettings> {
  const aiStatus = getKnowledgeAIConfigStatus();
  const defaults: IngestionSettings = {
    chunkSize: 1000,
    chunkOverlap: 200,
    maxFileSizeMb: 10,
    embeddingDimensions: aiStatus.embeddingDimensions,
    embeddingModel: aiStatus.embeddingModel ?? "text-embedding-3-small",
    maxRetrievalChunks: 8,
    similarityThreshold: 0.25,
  };

  const { data } = await supabase
    .from("knowledge_settings")
    .select(
      "chunk_size, chunk_overlap, max_file_size_mb, embedding_dimensions, embedding_model, max_retrieval_chunks, similarity_threshold",
    )
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (!data) return defaults;
  return {
    chunkSize: data.chunk_size ?? defaults.chunkSize,
    chunkOverlap: data.chunk_overlap ?? defaults.chunkOverlap,
    maxFileSizeMb: data.max_file_size_mb ?? defaults.maxFileSizeMb,
    embeddingDimensions:
      data.embedding_dimensions ?? defaults.embeddingDimensions,
    embeddingModel: data.embedding_model ?? defaults.embeddingModel,
    maxRetrievalChunks:
      data.max_retrieval_chunks ?? defaults.maxRetrievalChunks,
    similarityThreshold:
      data.similarity_threshold ?? defaults.similarityThreshold,
  };
}

export async function indexDocumentChunks(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId: string | null;
  documentId: string;
  jobId: string;
  userId: string;
  text: string;
  fileHash?: string;
  metadata?: Record<string, unknown>;
  settings: IngestionSettings;
}): Promise<{
  ok: true;
  chunksCreated: number;
  embedded: boolean;
  embeddingError?: string;
  embeddingTokens: number;
  estimatedCostUsd: number;
}> {
  const chunks = chunkText(params.text, {
    chunkSize: params.settings.chunkSize,
    chunkOverlap: params.settings.chunkOverlap,
  });

  if (chunks.length === 0) {
    throw new Error("Document produced zero searchable chunks after cleaning.");
  }

  await params.supabase
    .from("knowledge_processing_jobs")
    .update({ status: "processing", stage: "chunking", progress: 60 })
    .eq("id", params.jobId);

  const aiConfig = getKnowledgeAIConfigStatus(
    params.settings.embeddingDimensions,
  );

  let vectors: number[][] | null = null;
  let embeddingError: string | undefined;
  let embeddingProvider: string | null = null;
  let embeddingModel: string | null = null;
  let embeddingTokens = 0;
  let estimatedCostUsd = 0;

  if (aiConfig.embeddingConfigured) {
    await params.supabase
      .from("knowledge_processing_jobs")
      .update({ stage: "embedding", progress: 75 })
      .eq("id", params.jobId);

    try {
      const embResult = await generateEmbeddings(
        chunks.map((chunk) => chunk.content),
        {
          expectedDimensions: params.settings.embeddingDimensions,
          modelOverride: aiConfig.embeddingModel ?? params.settings.embeddingModel,
        },
      );
      vectors = embResult.embeddings;
      embeddingProvider = embResult.provider;
      embeddingModel = embResult.model;
      embeddingTokens = embResult.totalTokens;
      estimatedCostUsd = embResult.estimatedCostUsd;

      await params.supabase.from("ai_usage_logs").insert({
        organization_id: params.organizationId,
        business_unit_id: params.businessUnitId,
        user_id: params.userId,
        operation: "embedding",
        provider: embResult.provider,
        model: embResult.model,
        input_tokens: embResult.totalTokens,
        output_tokens: 0,
        total_tokens: embResult.totalTokens,
        estimated_cost_usd: embResult.estimatedCostUsd,
        metadata: {
          documentId: params.documentId,
          jobId: params.jobId,
          chunksCount: chunks.length,
        },
      });
    } catch (error) {
      embeddingError =
        error instanceof Error
          ? error.message
          : "Embedding generation failed.";
    }
  }

  // Replace existing chunks atomically for idempotency on retry/reprocess
  await params.supabase
    .from("knowledge_chunks")
    .delete()
    .eq("document_id", params.documentId)
    .eq("organization_id", params.organizationId);

  const chunkRows = chunks.map((chunk, idx) => ({
    organization_id: params.organizationId,
    business_unit_id: params.businessUnitId,
    document_id: params.documentId,
    chunk_index: chunk.chunkIndex,
    content: chunk.content,
    token_count: chunk.tokenEstimate,
    embedding_model: vectors ? embeddingModel : null,
    embedding_dimensions: vectors ? params.settings.embeddingDimensions : null,
    metadata: {
      ...chunk.metadata,
      ...(params.metadata ?? {}),
    },
    embedding: vectors ? JSON.stringify(vectors[idx]) : null,
  }));

  const { error: chunkInsertError } = await params.supabase
    .from("knowledge_chunks")
    .insert(chunkRows);

  if (chunkInsertError) {
    throw new Error(
      `Failed to store document chunks: ${chunkInsertError.message}`,
    );
  }

  await params.supabase
    .from("knowledge_documents")
    .update({
      chunk_count: chunks.length,
      processing_status: "completed",
      updated_by: params.userId,
    })
    .eq("id", params.documentId)
    .eq("organization_id", params.organizationId);

  await params.supabase
    .from("knowledge_processing_jobs")
    .update({
      status: "completed",
      stage: "completed",
      progress: 100,
      chunks_created: chunks.length,
      embedding_provider: embeddingProvider,
      embedding_model: embeddingModel,
      embedding_tokens: embeddingTokens,
      estimated_cost_usd: estimatedCostUsd,
      file_hash: params.fileHash ?? null,
      error_message: embeddingError ?? null,
      completed_at: new Date().toISOString(),
    })
    .eq("id", params.jobId);

  return {
    ok: true,
    chunksCreated: chunks.length,
    embedded: Boolean(vectors),
    embeddingError,
    embeddingTokens,
    estimatedCostUsd,
  };
}

export async function ingestUploadedKnowledgeDocument(params: {
  supabase: SupabaseClient;
  organizationId: string;
  activeBusinessUnitId: string;
  userId: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  title: string;
  description?: string;
  category: string;
  source?: string;
  authorAttribution?: string;
  tags: string[];
  visibility: "organization" | "business_unit" | "private";
  status: "draft" | "reviewed" | "approved" | "archived";
}): Promise<
  | {
      ok: true;
      documentId: string;
      jobId: string;
      storageSaved: boolean;
      storageWarning?: string;
      chunksCreated: number;
      embedded: boolean;
      embeddingError?: string;
    }
  | { ok: false; error: string; statusCode?: number }
> {
  const settings = await loadOrganizationKnowledgeSettings(
    params.supabase,
    params.organizationId,
  );
  const maxBytes = settings.maxFileSizeMb * 1024 * 1024;

  const validation = validateUploadFile({
    fileName: params.fileName,
    mimeType: params.mimeType,
    buffer: params.buffer,
    maxBytes,
  });
  if (!validation.ok) {
    return { ok: false, error: validation.error, statusCode: 400 };
  }

  const fileHash = createHash("sha256").update(params.buffer).digest("hex");
  const malwareCheck = await runMalwareScanIfConfigured({
    fileName: params.fileName,
    mimeType: params.mimeType,
    sha256: fileHash,
    sizeBytes: params.buffer.length,
  });
  if (!malwareCheck.ok) {
    return { ok: false, error: malwareCheck.error, statusCode: 422 };
  }

  let extracted;
  try {
    extracted = extractDocumentText({
      fileName: params.fileName,
      extension: validation.extension,
      buffer: params.buffer,
    });
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Document text could not be extracted.",
      statusCode: 422,
    };
  }

  const contentHash = createHash("sha256")
    .update(extracted.cleanedText)
    .digest("hex");

  const { data: duplicateDoc } = await params.supabase
    .from("knowledge_documents")
    .select("id, title")
    .eq("organization_id", params.organizationId)
    .eq("content_hash", contentHash)
    .maybeSingle();

  if (duplicateDoc) {
    return {
      ok: false,
      error: `Duplicate document detected: "${duplicateDoc.title}" already contains identical extracted content.`,
      statusCode: 409,
    };
  }

  const scopedBuId =
    params.visibility === "business_unit" ? params.activeBusinessUnitId : null;

  const { data: docRow, error: docError } = await params.supabase
    .from("knowledge_documents")
    .insert({
      organization_id: params.organizationId,
      business_unit_id: scopedBuId,
      title: params.title,
      description: params.description || null,
      category: params.category,
      content: extracted.cleanedText,
      source: params.source || params.fileName,
      source_type: "user_document",
      author_attribution: params.authorAttribution || null,
      tags: params.tags,
      visibility: params.visibility,
      status: params.status,
      file_name: params.fileName,
      mime_type: params.mimeType || null,
      file_size_bytes: params.buffer.length,
      content_hash: contentHash,
      processing_status: "processing",
      created_by: params.userId,
      updated_by: params.userId,
    })
    .select("id")
    .single();

  if (docError || !docRow) {
    return {
      ok: false,
      error:
        docError?.message ??
        "Knowledge document record could not be created. Verify database migrations.",
      statusCode: 500,
    };
  }

  const safeFileName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const storagePath = `${params.organizationId}/${docRow.id}/${safeFileName}`;
  let storageSaved = false;
  let storageWarning: string | undefined;

  const { error: uploadError } = await params.supabase.storage
    .from("knowledge-documents")
    .upload(storagePath, params.buffer, {
      contentType: params.mimeType || "application/octet-stream",
      upsert: false,
    });

  if (uploadError) {
    storageWarning = `Extracted text was saved, but binary storage upload was skipped (${uploadError.message}).`;
  } else {
    storageSaved = true;
    await params.supabase
      .from("knowledge_documents")
      .update({ storage_path: storagePath })
      .eq("id", docRow.id);
  }

  await params.supabase.from("knowledge_sources").insert({
    organization_id: params.organizationId,
    business_unit_id: scopedBuId,
    document_id: docRow.id,
    title: params.title,
    source_type: "user_document",
    author_attribution: params.authorAttribution || null,
    license_or_access_note: `Uploaded file: ${params.fileName} (${validation.extension.toUpperCase()}, ${params.buffer.length} bytes)`,
    tags: params.tags,
    status: params.status,
    created_by: params.userId,
    updated_by: params.userId,
  });

  const { data: jobRow, error: jobError } = await params.supabase
    .from("knowledge_processing_jobs")
    .insert({
      organization_id: params.organizationId,
      business_unit_id: scopedBuId,
      document_id: docRow.id,
      created_by: params.userId,
      status: "processing",
      stage: "extracting",
      progress: 40,
      file_hash: fileHash,
      started_at: new Date().toISOString(),
      metadata: {
        fileName: params.fileName,
        extension: validation.extension,
        wordCount: extracted.wordCount,
        pageOrSectionCount: extracted.pageOrSectionCount,
        malwareScanned: malwareCheck.scanned,
        storageSaved,
      },
    })
    .select("id")
    .single();

  if (jobError || !jobRow) {
    return {
      ok: false,
      error: "Document saved, but processing job could not be created.",
      statusCode: 500,
    };
  }

  try {
    const indexed = await indexDocumentChunks({
      supabase: params.supabase,
      organizationId: params.organizationId,
      businessUnitId: scopedBuId,
      documentId: docRow.id,
      jobId: jobRow.id,
      userId: params.userId,
      text: extracted.cleanedText,
      fileHash,
      metadata: {
        fileName: params.fileName,
        extension: validation.extension,
      },
      settings,
    });

    await recordKnowledgeAuditLog(params.supabase, {
      organizationId: params.organizationId,
      businessUnitId: scopedBuId,
      entityType: "knowledge_document",
      entityId: docRow.id,
      action: "upload_and_process",
      actorId: params.userId,
      details: {
        fileName: params.fileName,
        chunksCreated: indexed.chunksCreated,
        embedded: indexed.embedded,
        storageSaved,
      },
    });

    return {
      ok: true,
      documentId: docRow.id,
      jobId: jobRow.id,
      storageSaved,
      storageWarning,
      chunksCreated: indexed.chunksCreated,
      embedded: indexed.embedded,
      embeddingError: indexed.embeddingError,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Document chunking failed.";
    await params.supabase
      .from("knowledge_processing_jobs")
      .update({
        status: "failed",
        stage: "failed",
        progress: 100,
        error_message: message,
      })
      .eq("id", jobRow.id);
    await params.supabase
      .from("knowledge_documents")
      .update({ processing_status: "failed" })
      .eq("id", docRow.id);

    return { ok: false, error: message, statusCode: 500 };
  }
}

export async function retryKnowledgeProcessingJob(params: {
  supabase: SupabaseClient;
  organizationId: string;
  userId: string;
  jobId: string;
}): Promise<
  | { ok: true; chunksCreated: number; embedded: boolean; embeddingError?: string }
  | { ok: false; error: string; statusCode?: number }
> {
  const { data: job, error: jobError } = await params.supabase
    .from("knowledge_processing_jobs")
    .select("id, document_id, business_unit_id, retry_count, max_retries, status")
    .eq("id", params.jobId)
    .eq("organization_id", params.organizationId)
    .maybeSingle();

  if (jobError || !job) {
    return { ok: false, error: "Processing job not found.", statusCode: 404 };
  }

  const maxRetries = job.max_retries ?? 3;
  if (job.retry_count >= maxRetries && job.status === "failed") {
    return {
      ok: false,
      error: `Maximum retry limit (${maxRetries}) reached for this job.`,
      statusCode: 400,
    };
  }

  const { data: doc, error: docError } = await params.supabase
    .from("knowledge_documents")
    .select("id, business_unit_id, content, file_name, storage_path, mime_type")
    .eq("id", job.document_id)
    .eq("organization_id", params.organizationId)
    .maybeSingle();

  if (docError || !doc) {
    return {
      ok: false,
      error: "Linked knowledge document could not be loaded.",
      statusCode: 404,
    };
  }

  const nextRetryCount = (job.retry_count ?? 0) + 1;
  await params.supabase
    .from("knowledge_processing_jobs")
    .update({
      status: "processing",
      stage: "extracting",
      progress: 25,
      retry_count: nextRetryCount,
      error_message: null,
      started_at: new Date().toISOString(),
    })
    .eq("id", job.id);

  let textToProcess = cleanExtractedText(doc.content ?? "");
  if (!textToProcess && doc.storage_path && doc.file_name) {
    const { data: downloaded } = await params.supabase.storage
      .from("knowledge-documents")
      .download(doc.storage_path);
    if (downloaded) {
      const buf = Buffer.from(await downloaded.arrayBuffer());
      const ext = getFileExtension(doc.file_name) as SupportedExtension;
      const extracted = extractDocumentText({
        fileName: doc.file_name,
        extension: ext,
        buffer: buf,
      });
      textToProcess = extracted.cleanedText;
      await params.supabase
        .from("knowledge_documents")
        .update({ content: textToProcess })
        .eq("id", doc.id);
    }
  }

  if (!textToProcess) {
    const message = "No document content available to re-process.";
    await params.supabase
      .from("knowledge_processing_jobs")
      .update({
        status: "failed",
        stage: "failed",
        progress: 100,
        error_message: message,
      })
      .eq("id", job.id);
    return { ok: false, error: message, statusCode: 422 };
  }

  const settings = await loadOrganizationKnowledgeSettings(
    params.supabase,
    params.organizationId,
  );

  try {
    const result = await indexDocumentChunks({
      supabase: params.supabase,
      organizationId: params.organizationId,
      businessUnitId: doc.business_unit_id,
      documentId: doc.id,
      jobId: job.id,
      userId: params.userId,
      text: textToProcess,
      settings,
    });

    await recordKnowledgeAuditLog(params.supabase, {
      organizationId: params.organizationId,
      businessUnitId: doc.business_unit_id,
      entityType: "knowledge_processing_job",
      entityId: job.id,
      action: "retry_completed",
      actorId: params.userId,
      details: {
        retryCount: nextRetryCount,
        chunksCreated: result.chunksCreated,
        embedded: result.embedded,
      },
    });

    return {
      ok: true,
      chunksCreated: result.chunksCreated,
      embedded: result.embedded,
      embeddingError: result.embeddingError,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Job retry failed.";
    await params.supabase
      .from("knowledge_processing_jobs")
      .update({
        status: "failed",
        stage: "failed",
        progress: 100,
        error_message: message,
      })
      .eq("id", job.id);
    return { ok: false, error: message, statusCode: 500 };
  }
}
