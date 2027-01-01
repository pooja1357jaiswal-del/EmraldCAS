# Sales Knowledge Base & AI Sales Intelligence Setup

## Architecture

The Sales Knowledge Base & AI Sales Intelligence module is integrated into the existing EMRALD CAS multi-tenant, business-unit-scoped architecture:

- **Database & RLS**: Supabase PostgreSQL (`20261226001100_knowledge_base_schema.sql` + `20261226001200_knowledge_base_enhancements.sql`) with `pgvector` HNSW indexing, organization isolation, business-unit scoping, private-document creator isolation, audit logging (`knowledge_audit_logs`), AI usage/cost logging (`ai_usage_logs`), and organization RAG settings (`knowledge_settings`).
- **Storage**: Private Supabase Storage bucket `knowledge-documents` with per-organization and private-document RLS policies, plus authenticated download route `/api/knowledge/documents/[id]/download`.
- **Document Extraction & Chunking**: Server-side validation (extension, MIME, magic-byte/executable rejection, file size limits, optional `MALWARE_SCAN_WEBHOOK_URL`), clean text extraction for PDF (including `FlateDecode` & `/ToUnicode` CMap), DOCX (OOXML `word/document.xml`), CSV, Markdown, and TXT, SHA-256 duplicate content detection, overlapping chunking, and retryable `knowledge_processing_jobs`.
- **RAG & AI Sales Assistant**: `src/lib/knowledge/rag-service.ts` + `/api/knowledge/assistant` combine query embeddings (`match_knowledge_chunks` pgvector RPC with explicit keyword fallback when embeddings or RPC are unavailable), active business-unit focus topics, CRM prospect/contacts/activities, prospect research reports/findings, active service catalogue, approved 4Cs playbooks, objection library, and sales templates.
- **UI**: `/knowledge` exposes all 10 sections (Dashboard, Library, Document Uploads, External Resources, 4Cs Playbooks, Objection Library, Message Templates, AI Sales Assistant, Processing Jobs, Settings), linked directly from the sidebar (`AI Assistant` & `Knowledge`) and CRM Prospect Detail (`/crm/prospects/[id]`).

## File Upload Configuration

- Supported extensions: `.pdf`, `.docx`, `.txt`, `.md`, `.csv`.
- Default size limit: `10 MB` (configurable up to `50 MB` per organization in `knowledge_settings`).
- Security checks:
  - Magic-byte header verification (`%PDF-` for PDFs, `PK\x03\x04` for DOCX ZIP archives, UTF-8/UTF-16 check for text files).
  - Executable binary header blocking (MZ/PE, ELF, Mach-O).
  - Optional external scanner integration via server-side `MALWARE_SCAN_WEBHOOK_URL`.
- Storage bucket: `knowledge-documents` (private, `public = false`), created in migration `20261226001200`.

## AI Provider Configuration

Set server-side environment variables (never prefix with `NEXT_PUBLIC_`):

```bash
AI_PROVIDER_API_KEY=your_server_side_api_key
AI_PROVIDER_BASE_URL=https://provider.example/v1
AI_PROVIDER_MODEL=provider_model_name
```

- All completions enforce JSON mode, Zod validation (`structuredAssistantOutputSchema`), `60s` timeout, and exponential-backoff retries on HTTP 429/5xx.
- When missing, `/api/knowledge/assistant` returns HTTP `503` with a clear configuration message and still surfaces retrieved approved sources without fabricating AI responses.

## Embedding Provider Configuration

Configure embeddings independently (or reuse `AI_PROVIDER_API_KEY` / `AI_PROVIDER_BASE_URL` if using the same OpenAI-compatible host):

```bash
AI_EMBEDDING_API_KEY=your_embedding_api_key
AI_EMBEDDING_BASE_URL=https://embedding-provider.example/v1
AI_EMBEDDING_MODEL=text-embedding-3-small
AI_EMBEDDING_DIMENSIONS=1536
```

- Vector dimensions are validated on every embedding response (`validateVectorDimensions`) before storage or similarity RPC calls.
- Schema reserves `vector(1536)` on `knowledge_chunks.embedding` with an HNSW cosine index (`knowledge_chunks_embedding_hnsw_idx`).

## pgvector Setup

Migrations enable `create extension if not exists vector;`, create the HNSW index, and define `public.match_knowledge_chunks(...)` (`security invoker`, enforcing `is_org_member`, `status = 'approved'`, `visibility`, `business_unit_id`, `category`, and `tags` filtering).

## Database Migrations

1. `supabase/migrations/20261226001100_knowledge_base_schema.sql`
2. `supabase/migrations/20261226001200_knowledge_base_enhancements.sql`

Apply via Supabase CLI once authenticated (`npx supabase login`, `npx supabase link --project-ref <ref>`, `npx supabase db push`) or via Supabase SQL Editor in chronological order.

## RAG Retrieval

1. Authenticate user and resolve active organization + business unit (`requireOrganizationMembership`, `getActiveBusinessUnitContext`).
2. If embedding provider is configured, generate query embedding and call `public.match_knowledge_chunks`.
3. If embedding provider or `match_knowledge_chunks` RPC is unavailable, `runSalesAssistantRag` explicitly sets `retrievalMode = "keyword_fallback"`, records a transparent `vectorWarning`, and queries approved `knowledge_documents` scoped to the org/BU/creator.
4. Context assembly merges CRM prospect facts, research report evidence, approved playbooks/objections/templates, and retrieved knowledge chunks.
5. Assistant output separates:
   - Facts from CRM
   - Evidence from Research
   - Approved Internal Knowledge
   - AI-Generated Suggestions
6. `citedSourceIds` are strictly intersected with retrieved source IDs to eliminate invented citations.

## Permissions

- **Read**: Any active organization member (`owner`, `admin`, `manager`, `sales`, `researcher`, `viewer`) can read approved/draft org-wide and business-unit items; `private` documents and their chunks/storage objects are readable only by `created_by = auth.uid()`.
- **Create / Edit / Upload / Retry**: `owner`, `admin`, `manager`, `sales`, `researcher`.
- **Approve / Archive / Delete / Settings**: `owner`, `admin`, `manager`.
- **AI Conversations & Messages**: Visible only to the authenticated creator (`created_by = auth.uid()`) within their organization.

## Source Attribution & Content Ingestion Rules

- External references (such as YouTube channels and training videos) are stored in `knowledge_sources` strictly as attributed metadata links with `license_or_access_note`.
- Restricted sites and YouTube transcripts are **never** automatically scraped or bypassed.
- User-provided transcripts, licensed materials, and internal AI summaries (`is_ai_generated` / `is_ai_summary`) are explicitly distinguished from source material.

## Cost Management

- Both chat completions and embedding batches record token counts and indicative USD cost estimates (`estimateChatCostUsd`, `estimateEmbeddingCostUsd`) into `ai_usage_logs` and `ai_messages` / `knowledge_processing_jobs`.
- Dashboard displays cumulative organization token usage and estimated cost from real `ai_usage_logs` rows.

## Testing

Run the automated test suite and static checks:

```bash
node --import ./tests/ts-resolve-hook.mjs --test tests/knowledge-base.test.ts
npx tsc --noEmit
npm run lint
npm run build
```

Note: `tests/knowledge-base.test.ts` uses real PDF (`FlateDecode`), DOCX (`word/document.xml`), and CSV buffers, a local HTTP OpenAI-compatible mock server for embeddings/chat/failure testing, and an in-memory Supabase client stub. Live remote Supabase RLS verification requires applying migrations `001100` and `001200` to the linked Supabase project and testing with authenticated sessions.
