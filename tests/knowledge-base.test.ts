import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import { deflateRawSync, deflateSync } from "node:zlib";
import {
  chunkText,
  extractDocumentText,
  validateUploadFile,
} from "../src/lib/knowledge/file-parser";
import {
  generateEmbeddings,
  validateVectorDimensions,
} from "../src/lib/knowledge/ai-provider";
import {
  ingestUploadedKnowledgeDocument,
  retryKnowledgeProcessingJob,
} from "../src/lib/knowledge/ingestion-service";
import { runSalesAssistantRag } from "../src/lib/knowledge/rag-service";
import {
  objectionSchema,
  salesPlaybookSchema,
  salesTemplateSchema,
} from "../src/lib/knowledge/schemas";

function buildFlatePdfBuffer(lines: string[]): Buffer {
  const ops = lines
    .map((line, i) => `BT /F1 12 Tf 72 ${720 - i * 18} Td (${line}) Tj ET`)
    .join("\n");
  const compressed = deflateSync(Buffer.from(ops, "latin1"));
  const header = "%PDF-1.4\n";
  const obj1 = "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n";
  const obj2 = "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n";
  const obj3 =
    "3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj\n";
  const obj4Prefix = `4 0 obj << /Length ${compressed.length} /Filter /FlateDecode >> stream\n`;
  const obj4Suffix = "\nendstream\nendobj\n";
  const trailer = "trailer << /Root 1 0 R >>\n%%EOF\n";

  return Buffer.concat([
    Buffer.from(header + obj1 + obj2 + obj3 + obj4Prefix, "latin1"),
    compressed,
    Buffer.from(obj4Suffix + trailer, "latin1"),
  ]);
}

function buildDocxBuffer(paragraphs: string[]): Buffer {
  const xmlBody = paragraphs
    .map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`)
    .join("");
  const docXml = Buffer.from(
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${xmlBody}</w:body></w:document>`,
    "utf8",
  );
  const fileName = Buffer.from("word/document.xml", "utf8");
  const compressed = deflateRawSync(docXml);

  // Local file header (30 bytes + name)
  const localHeader = Buffer.alloc(30);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(20, 4);
  localHeader.writeUInt16LE(8, 8); // deflate
  localHeader.writeUInt32LE(compressed.length, 18);
  localHeader.writeUInt32LE(docXml.length, 22);
  localHeader.writeUInt16LE(fileName.length, 26);

  const localOffset = 0;
  const cdOffset = localHeader.length + fileName.length + compressed.length;

  // Central directory header (46 bytes + name)
  const cdHeader = Buffer.alloc(46);
  cdHeader.writeUInt32LE(0x02014b50, 0);
  cdHeader.writeUInt16LE(20, 4);
  cdHeader.writeUInt16LE(20, 6);
  cdHeader.writeUInt16LE(8, 10);
  cdHeader.writeUInt32LE(compressed.length, 20);
  cdHeader.writeUInt32LE(docXml.length, 24);
  cdHeader.writeUInt16LE(fileName.length, 28);
  cdHeader.writeUInt32LE(localOffset, 42);

  // EOCD (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(cdHeader.length + fileName.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);

  return Buffer.concat([
    localHeader,
    fileName,
    compressed,
    cdHeader,
    fileName,
    eocd,
  ]);
}

type TableRows = Record<string, Array<Record<string, unknown>>>;

function createInMemorySupabase(seed: Partial<TableRows> = {}) {
  const db: TableRows = {
    knowledge_documents: [],
    knowledge_chunks: [],
    knowledge_sources: [],
    knowledge_processing_jobs: [],
    knowledge_settings: [],
    knowledge_audit_logs: [],
    ai_usage_logs: [],
    ai_conversations: [],
    ai_messages: [],
    sales_playbooks: [],
    objection_library: [],
    sales_templates: [],
    services: [],
    prospects: [],
    contacts: [],
    activities: [],
    prospect_research_reports: [],
    prospect_research_findings: [],
    ...seed,
  };

  let idCounter = 1;
  const nextId = () => `00000000-0000-4000-8000-${String(idCounter++).padStart(12, "0")}`;

  function makeQuery(table: string) {
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
    let limitCount: number | null = null;
    let isHead = false;
    let op: "select" | "insert" | "update" | "delete" | "upsert" = "select";
    let payloadData: unknown = null;

    const api = {
      select(_cols?: string, opts?: { count?: string; head?: boolean }) {
        if (op === "select") {
          isHead = Boolean(opts?.head);
        }
        return api;
      },
      insert(rows: Record<string, unknown> | Array<Record<string, unknown>>) {
        op = "insert";
        payloadData = rows;
        return api;
      },
      update(patch: Record<string, unknown>) {
        op = "update";
        payloadData = patch;
        return api;
      },
      upsert(rows: Record<string, unknown>) {
        op = "upsert";
        payloadData = rows;
        return api;
      },
      delete() {
        op = "delete";
        return api;
      },
      eq(col: string, val: unknown) {
        filters.push((row) => row[col] === val);
        return api;
      },
      is(col: string, val: unknown) {
        filters.push((row) => (row[col] ?? null) === val);
        return api;
      },
      not(col: string, _op: string, val: unknown) {
        filters.push((row) => (row[col] ?? null) !== val);
        return api;
      },
      or(expr: string) {
        // Basic PostgREST OR parser for organization/business_unit/private & ilike filters
        filters.push((row) => {
          const parts = expr.split(",");
          return parts.some((part) => {
            if (part.startsWith("and(") && part.endsWith(")")) {
              const inner = part.slice(4, -1).split(",");
              return inner.every((sub) => matchSingle(row, sub));
            }
            return matchSingle(row, part);
          });
        });
        return api;
      },
      order() {
        return api;
      },
      limit(n: number) {
        limitCount = n;
        return api;
      },
      async single() {
        const res = await exec();
        const first = Array.isArray(res.data) ? res.data[0] : res.data;
        return { data: first ?? null, error: res.error };
      },
      async maybeSingle() {
        const res = await exec();
        const first = Array.isArray(res.data) ? res.data[0] : res.data;
        return { data: first ?? null, error: res.error };
      },
      then<TResult1 = unknown, TResult2 = never>(
        onfulfilled?: ((value: { data: unknown; error: null; count?: number }) => TResult1 | PromiseLike<TResult1>) | null,
        onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
      ) {
        return exec().then(onfulfilled, onrejected);
      },
    };

    function matchSingle(row: Record<string, unknown>, cond: string): boolean {
      if (cond.includes(".eq.")) {
        const [c, v] = cond.split(".eq.");
        return String(row[c] ?? "") === v;
      }
      if (cond.includes(".is.null")) {
        const c = cond.split(".is.null")[0];
        return (row[c] ?? null) === null;
      }
      if (cond.includes(".ilike.")) {
        const [c, pattern] = cond.split(".ilike.");
        const needle = pattern.replace(/%/g, "").toLowerCase();
        return String(row[c] ?? "").toLowerCase().includes(needle);
      }
      return true;
    }

    async function exec(): Promise<{ data: unknown; error: null; count?: number }> {
      const rows = db[table] ?? [];
      const matches = () => rows.filter((r) => filters.every((fn) => fn(r)));

      if (op === "insert") {
        const items = Array.isArray(payloadData) ? payloadData : [payloadData];
        const inserted = items.map((item) => {
          const row = {
            id: nextId(),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            ...(item as Record<string, unknown>),
          };
          rows.push(row);
          return row;
        });
        return { data: inserted, error: null };
      }

      if (op === "update") {
        const matched = matches();
        for (const r of matched) {
          Object.assign(r, payloadData, { updated_at: new Date().toISOString() });
        }
        return { data: matched, error: null };
      }

      if (op === "delete") {
        const toKeep = rows.filter((r) => !filters.every((fn) => fn(r)));
        db[table] = toKeep;
        return { data: [], error: null };
      }

      if (op === "upsert") {
        const item = payloadData as Record<string, unknown>;
        const row = { id: nextId(), ...item };
        rows.push(row);
        return { data: [row], error: null };
      }

      const matched = matches();
      const sliced = limitCount != null ? matched.slice(0, limitCount) : matched;
      return {
        data: isHead ? null : sliced,
        error: null,
        count: matched.length,
      };
    }

    return api;
  }

  return {
    db,
    from: (table: string) => makeQuery(table),
    storage: {
      from: () => ({
        upload: async () => ({ data: { path: "mock" }, error: null }),
        download: async () => ({ data: null, error: { message: "not mocked" } }),
        remove: async () => ({ data: [], error: null }),
      }),
    },
    rpc: async (fnName: string, args: Record<string, unknown>) => {
      if (fnName !== "match_knowledge_chunks") {
        return { data: null, error: { message: "Unknown RPC" } };
      }
      const queryVec = JSON.parse(String(args.p_query_embedding)) as number[];
      const orgId = args.p_organization_id;
      const buId = args.p_business_unit_id;
      const threshold = Number(args.p_match_threshold ?? 0.25);

      const results = db.knowledge_chunks
        .map((chunk) => {
          const doc = db.knowledge_documents.find(
            (d) => d.id === chunk.document_id && d.organization_id === orgId,
          );
          if (!doc || doc.status !== "approved" || !chunk.embedding) return null;
          // Enforce BU + org-wide + private isolation
          if (doc.visibility === "private") return null;
          if (doc.visibility === "business_unit" && buId && doc.business_unit_id !== buId) {
            return null;
          }
          const emb = JSON.parse(String(chunk.embedding)) as number[];
          const dot = emb.reduce((sum, v, i) => sum + v * (queryVec[i] ?? 0), 0);
          const normA = Math.sqrt(emb.reduce((sum, v) => sum + v * v, 0)) || 1;
          const normB = Math.sqrt(queryVec.reduce((sum, v) => sum + v * v, 0)) || 1;
          const similarity = dot / (normA * normB);
          if (similarity < threshold) return null;
          return {
            chunk_id: chunk.id,
            document_id: doc.id,
            document_title: doc.title,
            category: doc.category,
            source: doc.source,
            author_attribution: doc.author_attribution,
            business_unit_id: doc.business_unit_id,
            visibility: doc.visibility,
            chunk_index: chunk.chunk_index,
            content: chunk.content,
            metadata: chunk.metadata,
            similarity,
          };
        })
        .filter(Boolean);

      return { data: results, error: null };
    },
  };
}

test("1 & 2. Validates and extracts text from real PDF, DOCX, CSV, and MD; rejects unsupported files", () => {
  // Real compressed PDF
  const pdfBuf = buildFlatePdfBuffer([
    "SolarConnect ROI Playbook",
    "Recover missed solar enquiries within 60 seconds using AI outbound calling.",
  ]);
  const pdfValid = validateUploadFile({
    fileName: "solar-playbook.pdf",
    mimeType: "application/pdf",
    buffer: pdfBuf,
  });
  assert.equal(pdfValid.ok, true);
  const pdfText = extractDocumentText({
    fileName: "solar-playbook.pdf",
    extension: ".pdf",
    buffer: pdfBuf,
  });
  assert.match(pdfText.cleanedText, /SolarConnect ROI Playbook/);
  assert.match(pdfText.cleanedText, /missed solar enquiries/);

  // Real DOCX
  const docxBuf = buildDocxBuffer([
    "AutoClinic AI Receptionist Guide",
    "Never miss a dental patient enquiry after hours.",
  ]);
  const docxValid = validateUploadFile({
    fileName: "autoclinic.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: docxBuf,
  });
  assert.equal(docxValid.ok, true);
  const docxText = extractDocumentText({
    fileName: "autoclinic.docx",
    extension: ".docx",
    buffer: docxBuf,
  });
  assert.match(docxText.cleanedText, /AutoClinic AI Receptionist Guide/);

  // CSV
  const csvValid = validateUploadFile({
    fileName: "objections.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Objection,Response\nToo expensive,Focus on recovered leads", "utf8"),
  });
  assert.equal(csvValid.ok, true);
  const csvText = extractDocumentText({
    fileName: "objections.csv",
    extension: ".csv",
    buffer: Buffer.from("Objection,Response\nToo expensive,Focus on recovered leads", "utf8"),
  });
  assert.match(csvText.cleanedText, /Objection: Too expensive/);

  // Reject unsupported extension & MZ executable spoofed as .pdf
  const exeRejected = validateUploadFile({
    fileName: "payload.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03]),
  });
  assert.equal(exeRejected.ok, false);

  const unknownExt = validateUploadFile({
    fileName: "script.exe",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("hello"),
  });
  assert.equal(unknownExt.ok, false);
});

test("3. Chunks extracted text with overlap and metadata", () => {
  const longText = Array.from(
    { length: 30 },
    (_, i) => `Sentence ${i + 1}: Emerald Technologies delivers custom CRM and WhatsApp automation for growing SMEs.`,
  ).join(" ");
  const chunks = chunkText(longText, { chunkSize: 350, chunkOverlap: 80 });
  assert.ok(chunks.length >= 4);
  assert.equal(chunks[0].chunkIndex, 0);
  assert.equal(chunks[1].chunkIndex, 1);
  assert.ok(chunks[0].tokenEstimate > 0);
});

test("4, 5, 6, 7, 8 & 12. End-to-end ingestion, embeddings, vector RAG retrieval, BU filtering, cross-org isolation, and retries", async () => {
  const vector8 = [0.9, 0.1, 0.2, 0.0, 0.1, 0.3, 0.2, 0.4];
  let failAiCalls = false;

  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));

    if (failAiCalls) {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Simulated AI outage" }));
      return;
    }

    if (req.url === "/v1/embeddings") {
      const inputs = Array.isArray(body.input) ? body.input : [body.input];
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          data: inputs.map((_: unknown, index: number) => ({
            index,
            embedding: vector8,
          })),
          usage: { total_tokens: inputs.length * 25 },
        }),
      );
      return;
    }

    if (req.url === "/v1/chat/completions") {
      const userPayload = JSON.parse(body.messages[1].content);
      const validSourceId = userPayload.availableSources[0]?.id;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  summaryAnswer:
                    "Lead with missed-call recovery and speed-to-lead ROI for SolarConnect prospects.",
                  factsFromCrm: userPayload.prospectCrmContext
                    ? ["Prospect is in Solar industry"]
                    : [],
                  evidenceFromResearch: [],
                  approvedInternalKnowledge: [
                    "SolarConnect handles AI outbound calling within 60 seconds.",
                  ],
                  aiGeneratedSuggestions: [
                    "Ask how many solar enquiries go uncalled after 6 PM.",
                  ],
                  recommendedScriptOrMessage:
                    "Hi there, how are after-hours solar enquiries currently handled?",
                  followUpQuestions: ["What is your average residential system margin?"],
                  insufficientKnowledge: false,
                  knowledgeGaps: [],
                  // Include 1 valid ID + 1 hallucinated ID to prove stripping works
                  citedSourceIds: [validSourceId, "hallucinated-id-999"].filter(Boolean),
                }),
              },
            },
          ],
          usage: { prompt_tokens: 120, completion_tokens: 85, total_tokens: 205 },
        }),
      );
      return;
    }

    res.writeHead(404).end();
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const baseUrl = `http://127.0.0.1:${address.port}/v1`;

  const prevEnv = {
    AI_PROVIDER_API_KEY: process.env.AI_PROVIDER_API_KEY,
    AI_PROVIDER_BASE_URL: process.env.AI_PROVIDER_BASE_URL,
    AI_PROVIDER_MODEL: process.env.AI_PROVIDER_MODEL,
    AI_EMBEDDING_API_KEY: process.env.AI_EMBEDDING_API_KEY,
    AI_EMBEDDING_BASE_URL: process.env.AI_EMBEDDING_BASE_URL,
    AI_EMBEDDING_MODEL: process.env.AI_EMBEDDING_MODEL,
    AI_EMBEDDING_DIMENSIONS: process.env.AI_EMBEDDING_DIMENSIONS,
  };

  process.env.AI_PROVIDER_API_KEY = "test-key";
  process.env.AI_PROVIDER_BASE_URL = baseUrl;
  process.env.AI_PROVIDER_MODEL = "gpt-4o-mini";
  process.env.AI_EMBEDDING_API_KEY = "test-key";
  process.env.AI_EMBEDDING_BASE_URL = baseUrl;
  process.env.AI_EMBEDDING_MODEL = "text-embedding-3-small";
  process.env.AI_EMBEDDING_DIMENSIONS = "8";

  try {
    // Dimension validation check
    assert.throws(() => validateVectorDimensions([0.1, 0.2], 8));
    const emb = await generateEmbeddings(["hello world"], { expectedDimensions: 8 });
    assert.equal(emb.dimensions, 8);
    assert.equal(emb.totalTokens, 25);

    const orgA = "11111111-1111-4111-8111-111111111111";
    const orgB = "22222222-2222-4222-8222-222222222222";
    const buSolar = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const buAuto = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const userA = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

    const mockSupabase = createInMemorySupabase({
      knowledge_settings: [
        {
          organization_id: orgA,
          embedding_model: "text-embedding-3-small",
          embedding_dimensions: 8,
          chunk_size: 400,
          chunk_overlap: 80,
          max_retrieval_chunks: 5,
          similarity_threshold: 0.2,
          max_file_size_mb: 10,
        },
      ],
    });

    // Ingest PDF into Org A + SolarConnect BU
    const pdfBuf = buildFlatePdfBuffer([
      "SolarConnect Voice Agent Guide",
      "Call every inbound solar lead in under 60 seconds and qualify roof ownership.",
    ]);
    const ingestRes = await ingestUploadedKnowledgeDocument({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: mockSupabase as any,
      organizationId: orgA,
      activeBusinessUnitId: buSolar,
      userId: userA,
      fileName: "solarconnect-guide.pdf",
      mimeType: "application/pdf",
      buffer: pdfBuf,
      title: "SolarConnect Voice Agent Guide",
      category: "Product and service knowledge",
      source: "Internal SolarConnect Playbook",
      authorAttribution: "EMRALD Sales Ops",
      tags: ["solar", "voice-agent"],
      visibility: "business_unit",
      status: "approved",
    });

    assert.equal(ingestRes.ok, true);
    if (ingestRes.ok) {
      assert.equal(ingestRes.embedded, true);
      assert.ok(ingestRes.chunksCreated >= 1);
    }

    // Duplicate detection test
    const dupRes = await ingestUploadedKnowledgeDocument({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: mockSupabase as any,
      organizationId: orgA,
      activeBusinessUnitId: buSolar,
      userId: userA,
      fileName: "solarconnect-guide-copy.pdf",
      mimeType: "application/pdf",
      buffer: pdfBuf,
      title: "Duplicate Guide",
      category: "Product and service knowledge",
      tags: [],
      visibility: "business_unit",
      status: "approved",
    });
    assert.equal(dupRes.ok, false);

    // RAG Query for Org A + SolarConnect should succeed via vector mode and strip hallucinated citation
    const ragSolar = await runSalesAssistantRag({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: mockSupabase as any,
      organizationId: orgA,
      businessUnit: {
        id: buSolar,
        name: "SOLARCONNECT",
        slug: "solarconnect",
        industry: "Solar",
        description: null,
      },
      userId: userA,
      question: "How should I pitch SolarConnect voice agents?",
    });
    assert.equal(ragSolar.ok, true);
    if (ragSolar.ok) {
      assert.equal(ragSolar.data.retrievalMode, "vector");
      assert.equal(ragSolar.data.citations.length, 1);
      assert.equal(ragSolar.data.citations[0].title, "SolarConnect Voice Agent Guide");
      assert.ok(!ragSolar.data.answer.citedSourceIds.includes("hallucinated-id-999"));
    }

    // Business-unit isolation: AutoClinic BU must NOT retrieve SolarConnect BU-scoped doc
    const ragAuto = await runSalesAssistantRag({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: mockSupabase as any,
      organizationId: orgA,
      businessUnit: {
        id: buAuto,
        name: "AUTOCLINIC",
        slug: "autoclinic",
        industry: "Healthcare",
        description: null,
      },
      userId: userA,
      question: "How should I pitch SolarConnect voice agents?",
    });
    assert.equal(ragAuto.ok, true);
    if (ragAuto.ok) {
      assert.equal(ragAuto.data.citations.length, 0);
    }

    // Cross-organization isolation: Org B must retrieve 0 citations from Org A
    const ragOrgB = await runSalesAssistantRag({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: mockSupabase as any,
      organizationId: orgB,
      businessUnit: {
        id: buSolar,
        name: "SOLARCONNECT",
        slug: "solarconnect",
        industry: "Solar",
        description: null,
      },
      userId: userA,
      question: "How should I pitch SolarConnect voice agents?",
    });
    assert.equal(ragOrgB.ok, true);
    if (ragOrgB.ok) {
      assert.equal(ragOrgB.data.citations.length, 0);
    }

    // Document access permissions: Private document created by userA must NOT be returned to userB in Org A
    const userB = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const privatePdf = buildFlatePdfBuffer([
      "Confidential Founder Pricing Notes",
      "Private SolarConnect negotiation memo for userA only.",
    ]);
    const privateIngest = await ingestUploadedKnowledgeDocument({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: mockSupabase as any,
      organizationId: orgA,
      activeBusinessUnitId: buSolar,
      userId: userA,
      fileName: "private-memo.pdf",
      mimeType: "application/pdf",
      buffer: privatePdf,
      title: "Private Negotiation Memo",
      category: "Negotiation strategies",
      tags: ["private"],
      visibility: "private",
      status: "approved",
    });
    assert.equal(privateIngest.ok, true);

    const ragUserB = await runSalesAssistantRag({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: mockSupabase as any,
      organizationId: orgA,
      businessUnit: {
        id: buSolar,
        name: "SOLARCONNECT",
        slug: "solarconnect",
        industry: "Solar",
        description: null,
      },
      userId: userB,
      question: "What does the Private Negotiation Memo say?",
    });
    assert.equal(ragUserB.ok, true);
    if (ragUserB.ok) {
      assert.equal(
        ragUserB.data.citations.some((c) => c.title === "Private Negotiation Memo"),
        false,
      );
    }

    // Processing failure handling: encrypted/unreadable PDF rejected without fake success
    const encryptedPdf = Buffer.from("%PDF-1.4\n1 0 obj << /Encrypt 2 0 R >> endobj\n%%EOF", "latin1");
    const encryptedRes = await ingestUploadedKnowledgeDocument({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: mockSupabase as any,
      organizationId: orgA,
      activeBusinessUnitId: buSolar,
      userId: userA,
      fileName: "encrypted.pdf",
      mimeType: "application/pdf",
      buffer: encryptedPdf,
      title: "Encrypted PDF",
      category: "Sales frameworks",
      tags: [],
      visibility: "business_unit",
      status: "draft",
    });
    assert.equal(encryptedRes.ok, false);
    if (!encryptedRes.ok) {
      assert.match(encryptedRes.error, /Encrypted/i);
    }

    // AI provider failure handling
    failAiCalls = true;
    const failedRag = await runSalesAssistantRag({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: mockSupabase as any,
      organizationId: orgA,
      businessUnit: {
        id: buSolar,
        name: "SOLARCONNECT",
        slug: "solarconnect",
        industry: "Solar",
        description: null,
      },
      userId: userA,
      question: "Explain ROI for solar companies",
    });
    assert.equal(failedRag.ok, false);
    if (!failedRag.ok) {
      assert.equal(failedRag.statusCode, 502);
    }

    // Job retry flow
    failAiCalls = false;
    assert.ok(ingestRes.ok);
    const retryRes = await retryKnowledgeProcessingJob({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase: mockSupabase as any,
      organizationId: orgA,
      userId: userA,
      jobId: ingestRes.jobId,
    });
    assert.equal(retryRes.ok, true);
  } finally {
    Object.assign(process.env, prevEnv);
    server.close();
  }
});

test("9 & 10. Playbook, objection, template schemas and migration RLS boundaries are valid", () => {
  const pb = salesPlaybookSchema.safeParse({
    title: "4Cs Connection — AutoClinic",
    fourCsStage: "connection",
    visibility: "business_unit",
    objective: "Book a 10-minute clinic receptionist audit",
    status: "approved",
  });
  assert.equal(pb.success, true);

  const obj = objectionSchema.safeParse({
    category: "too_expensive",
    objection: "It costs too much",
    recommendedResponse: "Let's check missed bookings per week.",
    status: "approved",
  });
  assert.equal(obj.success, true);

  const tpl = salesTemplateSchema.safeParse({
    title: "WhatsApp Missed Enquiry Opener",
    channel: "whatsapp",
    fourCsStage: "connection",
    templateText: "Hi {{contact_name}}, quick question about {{business_name}}.",
    status: "approved",
  });
  assert.equal(tpl.success, true);

  // Verify SQL migration fixes private document visibility & defines match_knowledge_chunks
  const sql = readFileSync(
    path.join(
      process.cwd(),
      "supabase/migrations/20261226001200_knowledge_base_enhancements.sql",
    ),
    "utf8",
  );
  assert.match(sql, /visibility = 'private' and created_by = auth\.uid\(\)/);
  assert.match(sql, /create or replace function public\.match_knowledge_chunks/);
  assert.match(sql, /knowledge_storage_select/);
});
