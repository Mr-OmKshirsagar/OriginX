export interface VerificationSource {
  source: string;
  title?: string;
  description?: string;
  url?: string;
  published_at?: string;
  publishedAt?: string;
  published?: string;
  date?: string;
  similarity_score?: number;
  semantic_relevance_score?: number;
  stance_label?: "supports" | "contradicts" | "related" | "unrelated";
  stance_confidence?: number;
  article_quality_score?: number;
}

export interface ScoreBreakdown {
  mean_article_quality: number;
  trusted_ratio: number;
  support_ratio: number;
  contradiction_ratio: number;
}

export interface VerifyClaimResponse {
  status: string;
  message?: string;
  claim?: string;
  verification_result: string;
  verdict: string;
  credibility_score: number | null;
  summary: string;
  articles_found: number;
  sources: VerificationSource[];
  score_breakdown?: ScoreBreakdown;
  evidence_graph?: EvidenceGraph;
  warning?: string;
}

export type EvidenceSignal = "support_cue" | "challenge_cue" | "mixed_cues" | "related" | "unmatched";
export interface EvidencePassage {
  field: "title" | "description"; text: string; lexical_recall: number; shared_terms: string[];
  support_cues: string[]; challenge_cues: string[]; mutation_signals: string[]; eligible: boolean;
}
export interface EvidenceNode {
  id: string; kind: "claim" | "variant" | "article" | "source" | "group"; label: string;
  text?: string; title?: string; description?: string; url?: string | null; domain?: string | null;
  text_truncated?: boolean; publisher?: string; reported_publisher?: string; source_id?: string; duplicate_observations?: number;
  published_at?: string | null; date_precision?: "date" | "timestamp" | null; date_raw?: string | null;
  signal?: EvidenceSignal; passages?: EvidencePassage[]; passages_total?: number; relevance?: number; group_id?: string;
}
export interface EvidenceEdge {
  source: string; target: string; kind: EvidenceSignal | "reported_publisher" | "possible_dependence" | "narrative_candidate";
  semantic_similarity?: number | null; lexical_similarity?: number; mutation_signals?: string[]; candidate_basis?: string;
}
export interface EvidenceGraph {
  version: string; claim_id: string; provenance: "newsapi" | "cached_newsapi" | "synthetic";
  provider_status: "available" | "unavailable" | "synthetic"; retrieved_at: string | null; generated_at: string;
  nodes: EvidenceNode[]; edges: EvidenceEdge[];
  groups: Array<{id: string; article_ids: string[]; status: "possible_shared_provenance" | "independence_not_verified"; links: Array<{a: string; b: string; reasons: string[]}>}>;
  timeline: string[]; claim_dna: ClaimDna | null;
  review: {state: "provider_unavailable" | "conflicting_cues" | "one_sided_cues" | "no_directional_cues"; groups_with_support_cues: number; groups_with_challenge_cues: number; groups_with_both: number};
  coverage: {input_records: number; records_examined: number; unique_articles: number; duplicate_observations: number; reported_publishers: number; possible_dependence_groups: number; dated_articles: number; citable_articles: number; signals: Record<EvidenceSignal, number>};
  limitations: string[];
}

export interface DomainSecurityResult {
  url: string;
  domain?: string;
  domain_risk: "high" | "medium" | "low" | "unknown";
  reason: string;
  metadata?: {
    ip_address?: string | null;
    page_title?: string | null;
    redirect_hops?: number | null;
    registrar?: string | null;
    dns_a?: string[];
    dns_mx?: string[];
    ssl_expiry?: string | null;
    ssl_valid?: boolean | null;
    location?: string | null;
    country?: string | null;
    country_code?: string | null;
    isp?: string | null;
    domain_created_at?: string | null;
    domain_expires_at?: string | null;
    domain_age_days?: number | null;
  };
}

export interface DomainSecurityResponse {
  results: DomainSecurityResult[];
}

export interface RedditEdge {
  source: string;
  target: string;
  weight: number;
}

export interface RedditNode {
  id: string;
  label?: string;
  event_count?: number;
  is_patient_zero?: boolean;
  is_earliest_observed?: boolean;
  is_top_amplifier?: boolean;
}

export interface RedditTimelineEvent {
  title: string;
  detail: string;
  username?: string | null;
  summary?: string | null;
  time?: string | null;
  subreddit?: string | null;
  metadata?: string | null;
  metric?: string | null;
  dot_color?: string | null;
  line_color?: string | null;
}

export interface PropagationEvent {
  user_id: string;
  claim_text: string;
  timestamp?: string | null;
  narrative_key?: string | null;
  url?: string | null;
  domain?: string | null;
  subreddit?: string | null;
}

export type ClaimDnaMode = "auto" | "semantic" | "lexical";

export interface ClaimDna {
  version: string;
  method: string;
  requested_mode: ClaimDnaMode;
  semantic: {status: "ready" | "not_requested" | "not_configured" | "unavailable" | "partial"; model: string; revision: string | null; threshold: number; truncated_variant_ids: string[]; warning: string | null};
  variants: Array<{id: string; text: string; occurrences: number; script_profile: string}>;
  candidate_links: Array<{source: string; target: string; similarity: number; semantic_similarity: number | null; lexical_similarity: number; candidate_basis: "semantic" | "lexical" | "semantic_and_lexical"; cross_script: boolean; semantic_input_truncated: boolean; shared_terms: string[]; added_terms: string[]; removed_terms: string[]; mutation_signals: string[]}>;
  coverage: {variants_compared: number; total_variants: number; candidate_links_returned: number; candidate_links_total: number; pairs_evaluated: number; semantic_pairs_evaluated: number; cross_script_candidate_links: number};
  limitation: string;
}

export interface NarrativeObservation {
  platform?: string; user_id?: string | null; event_id?: string | null; parent_event_id?: string | null;
  timestamp?: string | null; permalink?: string | null; claim_text: string;
}
export interface NarrativeEvent {
  id: string; platform: string; external_id: string | null; parent_external_id: string | null; user_id: string;
  claim_text: string; timestamp: string | null; timestamp_raw: string | null; permalink: string | null;
  variant_id: string; observations: number; account_id: string | null; parent_status: string; parent_id?: string;
}
export interface NarrativeVariant {
  id: string; text: string; observations: number; dated_observations: number; accounts: number; platforms: string[];
  first_observed: string | null; last_observed: string | null; first_event_ids: string[]; event_ids: string[];
}
export interface NarrativeRelationship {
  source: string; target: string; kind: "similarity_candidate"; temporal_relation: "ordered" | "tied" | "unknown";
  earlier_variant: string | null; later_variant: string | null; gap_seconds: number | null;
  candidate_basis: string; semantic_similarity: number | null; lexical_similarity: number; cross_script: boolean;
  mutation_signals: string[]; added_terms: string[]; removed_terms: string[];
}
export interface NarrativeRecordedLink {
  source: string; target: string; kind: "recorded_parent_reference"; elapsed_seconds: number;
  variant_relation: "same_variant" | "related_candidate" | "different_or_unassessed"; mutation_signals: string[]; cross_account: boolean;
}
export interface NarrativeBucket {
  start: string; end_exclusive: string; observations: number; active_accounts: number; new_variants: number;
  cumulative_observations: number; cumulative_variants: number; cumulative_accounts: number; event_ids: string[];
}
export interface NarrativeEvolution {
  version: string; provenance: "synthetic" | "submitted" | "reddit"; provider_status: "synthetic" | "available" | "partial" | "unavailable";
  collection: {scope?: string; query?: string; started_at?: string; completed_at?: string; requested_posts?: number; requested_comments_per_post?: number; posts_returned?: number; comments_returned?: number; comment_requests_attempted?: number; comment_requests_failed?: number; comment_requests_skipped?: number} | null;
  coverage: {
    input_records: number; records_examined: number; records_excluded_by_limit: number; duplicate_records_collapsed: number;
    conflicting_records_excluded: number; conflicting_ids: Array<{platform: string; external_id: string; records_excluded: number}>;
    blank_records_excluded: number; oversized_records_excluded: number; unidentified_records_retained: number; unique_observations: number;
    dated_observations: number; undated_observations: number; unknown_account_observations: number; distinct_platform_accounts: number;
    unique_variants: number; variants_compared: number; possible_relationships_returned: number; possible_relationships_total: number;
    mutation_candidates: number; recorded_parent_links: number; parent_references_unresolved: number; parent_rejection_reasons: Record<string,number>;
  };
  events: NarrativeEvent[]; variants: NarrativeVariant[]; claim_dna: ClaimDna;
  candidate_relationships: NarrativeRelationship[]; recorded_links: NarrativeRecordedLink[];
  platforms: Array<{platform: string; observations: number; dated_observations: number; unique_accounts: number; variants: number}>;
  reply_activity: Array<{account_id: string; user_id: string; platform: string; observations: number; recorded_replies: number; distinct_other_replying_accounts: number}>;
  reply_activity_total_accounts: number;
  timeline: {bucket_seconds: number | null; buckets: NarrativeBucket[]; scope: string};
  earliest_observed: {timestamp: string; event_ids: string[]} | null; limitations: string[];
}
export interface NarrativeEvolutionRequest {
  mode: "synthetic" | "submitted" | "reddit"; comparison?: ClaimDnaMode; events?: NarrativeObservation[];
  query?: string; post_limit?: number; comments_per_post?: number; time_filter?: string;
}

export type RiskState = "insufficient" | "routine" | "watch" | "review_now";
export type RiskScenario = "surge" | "steady" | "gap";
export interface RiskObservation { event_id: string; timestamp: string; claim_text: string; }
export interface MonitoringWindow { start: string; coverage: "complete" | "partial" | "missing"; events: RiskObservation[]; }
export interface RiskImport { scope: string; reference_claim: string; window_minutes: 15 | 30 | 60; windows: MonitoringWindow[]; }
export type RiskRequest = {mode: "synthetic"; scenario: RiskScenario} | ({mode: "submitted"} & RiskImport);
export interface RiskWindow {
  start: string; end_exclusive: string; declared_coverage: MonitoringWindow["coverage"]; eligible: boolean;
  observed_records: number; comparable_count: number | null; input_records: number; duplicates_collapsed: number;
  invalid_rows: number; conflicting_rows: number; reused_rows: number; event_ids: string[];
  new_mutation_candidates: Array<{variant_id: string; text: string; similarity: number; signals: string[]; event_ids: string[]}>;
  baseline: {window_starts: string[]; counts: number[]; median: number; mad: number; total: number; surge_threshold: number} | null;
  projection: {target_start: string; target_end_exclusive: string; projected_count: number; persistence_count: number;
    recent_increments: number[]; reference_threshold: number; crosses_threshold: boolean} | null;
  state: RiskState; reasons: string[];
}
export interface RiskReport {
  version: string; provenance: "synthetic" | "submitted"; scenario?: RiskScenario; scope: string; reference_claim: string;
  window_minutes: number; coverage_authority: string; rules: Record<string,number>; windows: RiskWindow[]; latest: RiskWindow;
  backtest: {issued: number; evaluated: number; skipped_incomplete_next_window: number; pending: number;
    projection_mae: number | null; persistence_mae: number | null; crossing_hits: number; false_crossing_alerts: number;
    missed_crossings: number; evaluations: Array<{issued_at: string; target_start: string; actual_count: number; projected_count: number;
      persistence_count: number; reference_threshold: number; projected_crossing: boolean; observed_crossing: boolean}>};
  limitations: string[];
}

export interface EarliestObservation { user_id?: string; timestamp?: string; permalink?: string; scope?: string; }

export interface RedditAnalysis {
  patient_zero: string | null;
  earliest_observed?: EarliestObservation | null;
  claim_dna?: ClaimDna;
  spread_nodes: number;
  super_spreader: string | null;
  clusters: Array<{ cluster_id: string; event_count: number }>;
  graph: {
    nodes: string[];
    edges: RedditEdge[];
  };
  top_amplifier?: string | null;
  events_captured?: number;
  nodes?: RedditNode[];
  edges?: RedditEdge[];
  timeline?: RedditTimelineEvent[];
}

export interface RedditPropagationResponse {
  source: "reddit";
  query: string;
  events_count: number;
  events?: PropagationEvent[];
  nodes?: RedditNode[];
  edges?: RedditEdge[];
  events_captured?: number;
  patient_zero?: string | null;
  earliest_observed?: EarliestObservation | null;
  claim_dna?: ClaimDna;
  top_amplifier?: string | null;
  timeline?: RedditTimelineEvent[];
  analysis: RedditAnalysis;
  narrative_evolution?: NarrativeEvolution;
}

export interface AnomalyFinding {
  type: string;
  severity: "low" | "medium" | "high";
  score: number;
  accounts: string[];
  explanation?: string;
  domain?: string | null;
  narrative_key?: string | null;
}

export interface AnomalyDetectionResponse {
  events_count: number;
  anomalies: AnomalyFinding[];
}

export interface SuspiciousAccount {
  user_id: string;
  bot_risk_score: number;
  risk_level: "low" | "moderate" | "high";
  signals: string[];
}

export interface CoordinatedCluster {
  cluster_id: string;
  members: string[];
  shared_claim: string;
  cluster_risk_score: number;
}

export interface BotDetectionResponse {
  suspicious_accounts: SuspiciousAccount[];
  clusters: CoordinatedCluster[];
}

export interface TrendingNewsArticle {
  source: string;
  title: string;
  description: string;
  url: string;
  published_at: string;
  region: string;
  category: string;
}

export interface TrendingNewsResponse {
  generated_at: string;
  refresh_interval_minutes: number;
  trusted_only: boolean;
  trusted_source_count: number;
  skipped_untrusted_count: number;
  requested_country: string;
  local_country: string;
  category: string;
  articles_found: number;
  articles: TrendingNewsArticle[];
}

export interface DashboardTotals {
  total_verifications: number;
  true_claims: number;
  false_claims: number;
  uncertain_claims: number;
}

export interface DashboardChanges {
  total_verifications: string;
  true_claims: string;
  false_claims: string;
  uncertain_claims: string;
}

export interface DashboardRecentVerification {
  id: string;
  claim: string;
  score: number | null;
  status: string;
  created_at: string;
  sources: number;
}

export interface DashboardTrendingTopic {
  topic: string;
  count: number;
  trend: "up" | "down";
}

export interface DashboardSummaryResponse {
  generated_at: string;
  refresh_interval_seconds: number;
  totals: DashboardTotals;
  changes: DashboardChanges;
  recent_verifications: DashboardRecentVerification[];
  trending_topics: DashboardTrendingTopic[];
}

export interface HistoryVerificationItem {
  id: string;
  claim_text: string;
  verification_result: string;
  verdict: string;
  credibility_score: number | null;
  sources_count: number;
  created_at: string;
}

export interface HistoryVerificationsResponse {
  generated_at: string;
  refresh_interval_seconds: number;
  total: number;
  items: HistoryVerificationItem[];
}

const viteEnv = (import.meta as ImportMeta & { env?: Record<string, string> }).env;

function normalizeApiBaseUrl(value?: string): string {
  const raw = (value || "http://127.0.0.1:8000").trim();
  if (!raw) return "http://127.0.0.1:8000";

  const normalized = raw.replace(/\/$/, "");
  const ipv6WithProtocol = normalized.match(/^(https?:\/\/)(::1|[0-9a-f:]+)(:\d+)?$/i);
  if (ipv6WithProtocol && !ipv6WithProtocol[2].startsWith("[")) {
    const [, protocol, host, port = ""] = ipv6WithProtocol;
    return `${protocol}[${host}]${port}`;
  }

  const bareIpv6 = normalized.match(/^(::1|[0-9a-f:]+)(:\d+)?$/i);
  if (bareIpv6 && !normalized.includes("://")) {
    const [, host, port = ""] = bareIpv6;
    return `http://[${host}]${port}`;
  }

  return normalized;
}

const API_BASE_URL = normalizeApiBaseUrl(viteEnv?.VITE_API_BASE_URL);

async function requestJson<T>(path: string, options?: RequestInit): Promise<T> {
  const isFormData = typeof FormData !== "undefined" && options?.body instanceof FormData;
  const headers = isFormData
    ? { ...(options?.headers || {}) }
    : {
        "Content-Type": "application/json",
        ...(options?.headers || {}),
      };

  const requestUrl = `${API_BASE_URL}${path}`;
  let response: Response;
  try {
    response = await fetch(requestUrl, {
      headers,
      ...options,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/invalid ipv6 url/i.test(message)) {
      throw new Error(`Invalid API URL: ${requestUrl}. Check VITE_API_BASE_URL and use brackets for IPv6 addresses, e.g. http://[::1]:8000.`);
    }
    throw error;
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const detail =
      payload && typeof payload === "object" && "detail" in payload
        ? (() => {
            const detail = (payload as {detail?: unknown}).detail;
            if (Array.isArray(detail)) return detail.slice(0, 4).map(issue =>
              `${Array.isArray(issue?.loc) ? issue.loc.join(".") : "Input"}: ${typeof issue?.msg === "string" ? issue.msg : "Invalid value"}`).join("; ");
            return typeof detail === "string" ? detail : "Invalid request";
          })()
        : `HTTP ${response.status}`;
    throw new Error(detail);
  }

  return payload as T;
}

export function compareClaimDna(claims: string[], mode: ClaimDnaMode = "auto"): Promise<ClaimDna> {
  return requestJson<ClaimDna>("/analysis/claim-dna", {
    method: "POST",
    body: JSON.stringify({ mode, events: claims.map((claim_text, index) => ({ user_id: "submitted", event_id: `input-${index + 1}`, claim_text })) }),
  });
}

export function investigateEvidence(input: {mode: "live" | "synthetic"; claim?: string; variants?: string[]}): Promise<EvidenceGraph> {
  return requestJson<EvidenceGraph>("/analysis/evidence-graph", {
    method: "POST", body: JSON.stringify(input),
  });
}

export function verifyClaim(text: string, language?: string): Promise<VerifyClaimResponse> {
  return requestJson<VerifyClaimResponse>("/verify-claim", {
    method: "POST",
    body: JSON.stringify({ text, language, include_evidence_graph: true }),
  });
}

export function extractTextFromImage(input: { imageData: string; contentType: string }): Promise<{ text: string }> {
  return requestJson<{ text: string }>("/analysis/ocr-image", {
    method: "POST",
    body: JSON.stringify({
      image_data: input.imageData,
      content_type: input.contentType,
    }),
  });
}

export function analyzeDomainSecurity(input: { url?: string; claim_text?: string }): Promise<DomainSecurityResponse> {
  return requestJson<DomainSecurityResponse>("/analysis/domain-security", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function analyzeRiskAlerts(input: RiskRequest): Promise<RiskReport> {
  return requestJson<RiskReport>("/analysis/risk-alerts", {method: "POST", body: JSON.stringify(input)});
}

export function analyzeNarrativeEvolution(input: NarrativeEvolutionRequest): Promise<NarrativeEvolution> {
  return requestJson<NarrativeEvolution>("/analysis/narrative-evolution", { method: "POST", body: JSON.stringify(input) });
}

export function analyzeRedditPropagation(input: {
  include_evolution?: boolean;
  query: string;
  limit?: number;
  include_comments?: boolean;
  comments_per_post?: number;
  sort?: string;
  time_filter?: string;
}): Promise<RedditPropagationResponse> {
  return requestJson<RedditPropagationResponse>("/analysis/reddit-propagation", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function analyzeAnomalies(events: PropagationEvent[]): Promise<AnomalyDetectionResponse> {
  return requestJson<AnomalyDetectionResponse>("/analysis/anomaly-detection", {
    method: "POST",
    body: JSON.stringify({ events }),
  });
}

export function analyzeBots(events: PropagationEvent[]): Promise<BotDetectionResponse> {
  return requestJson<BotDetectionResponse>("/analysis/bot-detection", {
    method: "POST",
    body: JSON.stringify({ events }),
  });
}

export function healthCheck(): Promise<{ status: string }> {
  return requestJson<{ status: string }>("/health");
}

export function getTrendingNews(input?: {
  limit?: number;
  country?: string;
  category?: string;
  local_country?: string;
}): Promise<TrendingNewsResponse> {
  const params = new URLSearchParams();
  if (typeof input?.limit === "number") params.set("limit", String(input.limit));
  if (input?.country) params.set("country", input.country);
  if (input?.category) params.set("category", input.category);
  if (input?.local_country) params.set("local_country", input.local_country);

  const suffix = params.toString() ? `?${params.toString()}` : "";
  return requestJson<TrendingNewsResponse>(`/analysis/trending-news${suffix}`);
}

export function getDashboardSummary(input?: { limit?: number }): Promise<DashboardSummaryResponse> {
  const params = new URLSearchParams();
  if (typeof input?.limit === "number") params.set("limit", String(input.limit));
  const suffix = params.toString() ? `?${params.toString()}` : "";
  return requestJson<DashboardSummaryResponse>(`/dashboard/summary${suffix}`);
}

export function getHistoryVerifications(input?: { limit?: number }): Promise<HistoryVerificationsResponse> {
  const params = new URLSearchParams();
  if (typeof input?.limit === "number") params.set("limit", String(input.limit));
  const suffix = params.toString() ? `?${params.toString()}` : "";
  return requestJson<HistoryVerificationsResponse>(`/history/verifications${suffix}`);
}

export interface MonthlyCountResponse {
  month: string;
  count: number;
}

export function getMonthlyVerificationCount(): Promise<MonthlyCountResponse> {
  return requestJson<MonthlyCountResponse>("/dashboard/monthly-count");
}
