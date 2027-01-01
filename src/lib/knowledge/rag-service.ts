import type { SupabaseClient } from "@supabase/supabase-js";
import {
  generateEmbeddings,
  generateStructuredSalesAnswer,
  getKnowledgeAIConfigStatus,
} from "./ai-provider";
import { resolveBusinessUnitFocusTopics } from "./constants";
import { loadOrganizationKnowledgeSettings } from "./ingestion-service";
import type { StructuredAssistantOutput } from "./schemas";

export interface RetrievedCitation {
  id: string;
  kind: "document" | "playbook" | "objection" | "template";
  title: string;
  source: string | null;
  author: string | null;
  similarity: number | null;
  excerpt: string;
}

export interface AssistantExecutionResult {
  conversationId: string;
  messageId: string;
  retrievalMode: "vector" | "keyword_fallback" | "none";
  vectorWarning: string | null;
  answer: StructuredAssistantOutput;
  citations: RetrievedCitation[];
  provider: string;
  model: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
    embeddingTokens: number;
    estimatedCostUsd: number;
  };
}

export async function runSalesAssistantRag(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnit: {
    id: string;
    name: string;
    slug: string;
    industry: string | null;
    description: string | null;
  };
  userId: string;
  question: string;
  prospectId?: string;
  conversationId?: string;
}): Promise<
  | { ok: true; data: AssistantExecutionResult }
  | {
      ok: false;
      statusCode: number;
      error: string;
      retrievalMode?: "vector" | "keyword_fallback" | "none";
      retrievedCitations?: RetrievedCitation[];
    }
> {
  const settings = await loadOrganizationKnowledgeSettings(
    params.supabase,
    params.organizationId,
  );
  const aiStatus = getKnowledgeAIConfigStatus(settings.embeddingDimensions);

  // 1. Load services & offers for active business unit
  const [servicesRes, playbooksRes, objectionsRes, templatesRes] =
    await Promise.all([
      params.supabase
        .from("services")
        .select("id, name, category, target_customer, pricing_model, starting_price, currency, description")
        .eq("organization_id", params.organizationId)
        .eq("business_unit_id", params.businessUnit.id)
        .eq("status", "active")
        .limit(20),
      params.supabase
        .from("sales_playbooks")
        .select("id, title, four_cs_stage, objective, target_audience, when_to_use, steps, example_scripts, common_mistakes, success_criteria, source_references")
        .eq("organization_id", params.organizationId)
        .eq("status", "approved")
        .or(`business_unit_id.is.null,business_unit_id.eq.${params.businessUnit.id}`)
        .limit(12),
      params.supabase
        .from("objection_library")
        .select("id, category, objection, underlying_concern, recommended_response, follow_up_question, supporting_framework, source_reference")
        .eq("organization_id", params.organizationId)
        .eq("status", "approved")
        .or(`business_unit_id.is.null,business_unit_id.eq.${params.businessUnit.id}`)
        .limit(20),
      params.supabase
        .from("sales_templates")
        .select("id, title, channel, four_cs_stage, template_text, source_reference")
        .eq("organization_id", params.organizationId)
        .eq("status", "approved")
        .or(`business_unit_id.is.null,business_unit_id.eq.${params.businessUnit.id}`)
        .limit(12),
    ]);

  // 2. Load optional authorized prospect CRM + research context
  let prospectContext: Record<string, unknown> | null = null;
  let researchContext: Record<string, unknown> | null = null;

  if (params.prospectId) {
    const { data: prospect } = await params.supabase
      .from("prospects")
      .select(
        "id, business_name, website, industry, business_type, description, location, city, state, country, phone, email, qualification_status, verification_status, lead_score, notes, last_contacted_at, next_follow_up_at",
      )
      .eq("id", params.prospectId)
      .eq("organization_id", params.organizationId)
      .eq("business_unit_id", params.businessUnit.id)
      .is("archived_at", null)
      .maybeSingle();

    if (!prospect) {
      return {
        ok: false,
        statusCode: 404,
        error: "Prospect was not found in your active business unit.",
      };
    }

    const [contactsRes, activitiesRes, reportRes] = await Promise.all([
      params.supabase
        .from("contacts")
        .select("full_name, designation, email, phone, is_primary")
        .eq("prospect_id", prospect.id)
        .eq("organization_id", params.organizationId)
        .eq("business_unit_id", params.businessUnit.id)
        .limit(8),
      params.supabase
        .from("activities")
        .select("activity_type, title, description, outcome, occurred_at")
        .eq("prospect_id", prospect.id)
        .eq("organization_id", params.organizationId)
        .eq("business_unit_id", params.businessUnit.id)
        .order("occurred_at", { ascending: false })
        .limit(8),
      params.supabase
        .from("prospect_research_reports")
        .select("id, executive_summary, business_profile, digital_presence, challenges, opportunities, missing_information, sales_angle, discovery_questions, research_confidence, research_timestamp")
        .eq("prospect_id", prospect.id)
        .eq("organization_id", params.organizationId)
        .eq("business_unit_id", params.businessUnit.id)
        .order("research_timestamp", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    prospectContext = {
      prospect,
      contacts: contactsRes.data ?? [],
      recentActivities: activitiesRes.data ?? [],
    };

    if (reportRes.data) {
      const { data: findings } = await params.supabase
        .from("prospect_research_findings")
        .select("finding_text, evidence_type, confidence, source_url, source_reference")
        .eq("report_id", reportRes.data.id)
        .eq("organization_id", params.organizationId)
        .limit(20);

      researchContext = {
        report: reportRes.data,
        findings: findings ?? [],
      };
    }
  }

  // 3. Knowledge retrieval: Vector similarity search first, honest keyword fallback otherwise
  const citations: RetrievedCitation[] = [];
  let retrievalMode: "vector" | "keyword_fallback" | "none" = "none";
  let vectorWarning: string | null = null;
  let embeddingTokens = 0;
  let embeddingCostUsd = 0;

  if (aiStatus.embeddingConfigured) {
    try {
      const queryEmb = await generateEmbeddings([params.question], {
        expectedDimensions: settings.embeddingDimensions,
        modelOverride: aiStatus.embeddingModel ?? settings.embeddingModel,
      });
      embeddingTokens = queryEmb.totalTokens;
      embeddingCostUsd = queryEmb.estimatedCostUsd;

      await params.supabase.from("ai_usage_logs").insert({
        organization_id: params.organizationId,
        business_unit_id: params.businessUnit.id,
        user_id: params.userId,
        operation: "embedding",
        provider: queryEmb.provider,
        model: queryEmb.model,
        input_tokens: queryEmb.totalTokens,
        output_tokens: 0,
        total_tokens: queryEmb.totalTokens,
        estimated_cost_usd: queryEmb.estimatedCostUsd,
        metadata: { operation: "assistant_query" },
      });

      const { data: matches, error: rpcError } = await params.supabase.rpc(
        "match_knowledge_chunks",
        {
          p_organization_id: params.organizationId,
          p_query_embedding: JSON.stringify(queryEmb.embeddings[0]),
          p_business_unit_id: params.businessUnit.id,
          p_match_threshold: settings.similarityThreshold,
          p_match_count: settings.maxRetrievalChunks,
        },
      );

      if (rpcError) {
        vectorWarning = `Vector RPC unavailable (${rpcError.message}); using keyword retrieval.`;
      } else {
        retrievalMode = "vector";
        for (const match of (matches ?? []) as Array<{
          document_id: string;
          document_title: string;
          source: string | null;
          author_attribution: string | null;
          similarity: number;
          content: string;
        }>) {
          citations.push({
            id: match.document_id,
            kind: "document",
            title: match.document_title,
            source: match.source,
            author: match.author_attribution,
            similarity: Number(match.similarity.toFixed(4)),
            excerpt: match.content,
          });
        }
      }
    } catch (error) {
      vectorWarning =
        error instanceof Error
          ? `Embedding search failed (${error.message}); fell back to keyword search.`
          : "Embedding search failed; fell back to keyword search.";
    }
  } else {
    vectorWarning =
      "Embedding provider is not configured; using approved-document keyword retrieval instead of pgvector similarity.";
  }

  // Fallback or supplement if vector search couldn't run or returned 0 chunks
  if (retrievalMode !== "vector") {
    const terms = params.question
      .split(/\W+/)
      .map((term) => term.trim())
      .filter((term) => term.length >= 3)
      .slice(0, 6);

    let docQuery = params.supabase
      .from("knowledge_documents")
      .select("id, title, category, content, source, author_attribution, visibility, business_unit_id, created_by")
      .eq("organization_id", params.organizationId)
      .eq("status", "approved")
      .or(
        `visibility.eq.organization,and(visibility.eq.business_unit,business_unit_id.eq.${params.businessUnit.id}),and(visibility.eq.private,created_by.eq.${params.userId})`,
      )
      .limit(settings.maxRetrievalChunks);

    if (terms.length > 0) {
      const orFilters = terms
        .flatMap((term) => [
          `title.ilike.%${term}%`,
          `content.ilike.%${term}%`,
          `category.ilike.%${term}%`,
        ])
        .join(",");
      docQuery = docQuery.or(orFilters);
    }

    const { data: docs, error: docsError } = await docQuery;
    if (docsError) {
      return {
        ok: false,
        statusCode: 503,
        error: "Knowledge retrieval is unavailable. Verify Supabase migrations.",
      };
    }

    if ((docs ?? []).length > 0) {
      retrievalMode = "keyword_fallback";
      for (const doc of docs ?? []) {
        citations.push({
          id: doc.id,
          kind: "document",
          title: doc.title,
          source: doc.source,
          author: doc.author_attribution,
          similarity: null,
          excerpt: doc.content.slice(0, 3000),
        });
      }
    }
  }

  // Add approved playbooks, objections, and templates to citation pool
  const playbookRows = playbooksRes.data ?? [];
  const objectionRows = objectionsRes.data ?? [];
  const templateRows = templatesRes.data ?? [];

  for (const pb of playbookRows) {
    citations.push({
      id: pb.id,
      kind: "playbook",
      title: `Playbook (${pb.four_cs_stage}): ${pb.title}`,
      source: Array.isArray(pb.source_references)
        ? (pb.source_references[0] as string | undefined) ?? "Internal Playbook"
        : "Internal Playbook",
      author: null,
      similarity: null,
      excerpt: [pb.objective, pb.when_to_use].filter(Boolean).join(" — "),
    });
  }
  for (const obj of objectionRows) {
    citations.push({
      id: obj.id,
      kind: "objection",
      title: `Objection: ${obj.objection}`,
      source: obj.source_reference ?? obj.supporting_framework ?? "Objection Library",
      author: null,
      similarity: null,
      excerpt: obj.recommended_response ?? obj.underlying_concern ?? "",
    });
  }
  for (const tpl of templateRows) {
    citations.push({
      id: tpl.id,
      kind: "template",
      title: `Template (${tpl.channel}): ${tpl.title}`,
      source: tpl.source_reference ?? "Sales Templates",
      author: null,
      similarity: null,
      excerpt: tpl.template_text.slice(0, 600),
    });
  }

  // Check AI chat configuration before calling LLM
  if (!aiStatus.chatConfigured) {
    return {
      ok: false,
      statusCode: 503,
      error:
        "AI assistant is not configured. Set AI_PROVIDER_API_KEY, AI_PROVIDER_BASE_URL, and AI_PROVIDER_MODEL server-side.",
      retrievalMode,
      retrievedCitations: citations,
    };
  }

  // 4. Load authorized conversation history if conversationId provided
  let activeConversationId = params.conversationId || "";
  let conversationHistory: Array<{ role: string; content: string }> = [];

  if (activeConversationId) {
    const { data: conv } = await params.supabase
      .from("ai_conversations")
      .select("id")
      .eq("id", activeConversationId)
      .eq("organization_id", params.organizationId)
      .eq("created_by", params.userId)
      .maybeSingle();

    if (conv) {
      const { data: prevMsgs } = await params.supabase
        .from("ai_messages")
        .select("role, content")
        .eq("conversation_id", conv.id)
        .eq("organization_id", params.organizationId)
        .order("created_at", { ascending: true })
        .limit(10);
      conversationHistory = (prevMsgs ?? []).map((m) => ({
        role: m.role,
        content: m.content.slice(0, 1500),
      }));
    } else {
      activeConversationId = "";
    }
  }

  if (!activeConversationId) {
    const { data: newConv, error: convErr } = await params.supabase
      .from("ai_conversations")
      .insert({
        organization_id: params.organizationId,
        business_unit_id: params.businessUnit.id,
        prospect_id: params.prospectId || null,
        created_by: params.userId,
        title: params.question.slice(0, 100),
      })
      .select("id")
      .single();

    if (convErr || !newConv) {
      return {
        ok: false,
        statusCode: 500,
        error: "Could not initialize AI conversation record.",
      };
    }
    activeConversationId = newConv.id;
  }

  // Save user message first
  await params.supabase.from("ai_messages").insert({
    organization_id: params.organizationId,
    conversation_id: activeConversationId,
    role: "user",
    content: params.question,
  });

  // 5. Call structured AI provider
  const systemPrompt = [
    "You are the EMRALD CAS AI Sales Intelligence Assistant.",
    "You MUST return valid JSON with exact keys:",
    "summaryAnswer (string), factsFromCrm (string[]), evidenceFromResearch (string[]), approvedInternalKnowledge (string[]), aiGeneratedSuggestions (string[]), recommendedScriptOrMessage (string|null), followUpQuestions (string[]), insufficientKnowledge (boolean), knowledgeGaps (string[]), citedSourceIds (string[]).",
    "Strict Grounding Rules:",
    "1. NEVER invent CRM facts, research findings, or source citations.",
    "2. ONLY put IDs present in availableSources[].id into citedSourceIds.",
    "3. Explicitly distinguish CRM facts, research evidence, approved internal knowledge, and AI-generated suggestions.",
    "4. If approved knowledge or prospect data is insufficient to answer confidently, set insufficientKnowledge: true and list the gaps in knowledgeGaps.",
    "5. Never suggest deceptive urgency, fabricated scarcity, or misleading guarantees.",
  ].join("\n");

  let llmResult;
  try {
    llmResult = await generateStructuredSalesAnswer({
      systemPrompt,
      userContextPayload: {
        question: params.question,
        activeBusinessUnit: {
          ...params.businessUnit,
          domainFocusTopics: resolveBusinessUnitFocusTopics(
            params.businessUnit.slug || params.businessUnit.name,
          ),
        },
        serviceCatalogue: servicesRes.data ?? [],
        prospectCrmContext: prospectContext,
        prospectResearchContext: researchContext,
        approvedPlaybooks: playbookRows,
        approvedObjections: objectionRows,
        approvedTemplates: templateRows,
        retrievedKnowledgeChunksOrDocs: citations.filter(
          (c) => c.kind === "document",
        ),
        availableSources: citations.map((c) => ({
          id: c.id,
          kind: c.kind,
          title: c.title,
          source: c.source,
        })),
        conversationHistory,
      },
    });
  } catch (error) {
    return {
      ok: false,
      statusCode: 502,
      error:
        error instanceof Error
          ? error.message
          : "AI sales assistant failed to generate a response.",
      retrievalMode,
      retrievedCitations: citations,
    };
  }

  // Strictly verify citations — strip any hallucinated source ID
  const validCitationMap = new Map(citations.map((c) => [c.id, c]));
  const verifiedCitations = llmResult.data.citedSourceIds
    .map((id) => validCitationMap.get(id))
    .filter((c): c is RetrievedCitation => Boolean(c));

  const sanitizedAnswer: StructuredAssistantOutput = {
    ...llmResult.data,
    citedSourceIds: verifiedCitations.map((c) => c.id),
  };

  const totalCostUsd = Number(
    (llmResult.usage.estimatedCostUsd + embeddingCostUsd).toFixed(6),
  );

  // Persist assistant message & usage log
  const { data: assistantMsg } = await params.supabase
    .from("ai_messages")
    .insert({
      organization_id: params.organizationId,
      conversation_id: activeConversationId,
      role: "assistant",
      content: JSON.stringify(sanitizedAnswer),
      citations: verifiedCitations,
      provider: llmResult.provider,
      model: llmResult.model,
      input_tokens: llmResult.usage.inputTokens,
      output_tokens: llmResult.usage.outputTokens,
      embedding_tokens: embeddingTokens,
      estimated_cost_usd: totalCostUsd,
      retrieval_mode: retrievalMode,
    })
    .select("id")
    .single();

  await params.supabase.from("ai_usage_logs").insert({
    organization_id: params.organizationId,
    business_unit_id: params.businessUnit.id,
    user_id: params.userId,
    operation: "chat_completion",
    provider: llmResult.provider,
    model: llmResult.model,
    input_tokens: llmResult.usage.inputTokens,
    output_tokens: llmResult.usage.outputTokens,
    total_tokens: llmResult.usage.totalTokens,
    estimated_cost_usd: llmResult.usage.estimatedCostUsd,
    metadata: {
      conversationId: activeConversationId,
      retrievalMode,
      citationsCount: verifiedCitations.length,
    },
  });

  return {
    ok: true,
    data: {
      conversationId: activeConversationId,
      messageId: assistantMsg?.id ?? "",
      retrievalMode,
      vectorWarning,
      answer: sanitizedAnswer,
      citations: verifiedCitations,
      provider: llmResult.provider,
      model: llmResult.model,
      usage: {
        inputTokens: llmResult.usage.inputTokens,
        outputTokens: llmResult.usage.outputTokens,
        embeddingTokens,
        estimatedCostUsd: totalCostUsd,
      },
    },
  };
}
