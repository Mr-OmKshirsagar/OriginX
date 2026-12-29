import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { motion } from 'motion/react';
import {
  Sparkles,
  ArrowRight,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  Image as ImageIcon,
  Upload,
  Facebook,
  Newspaper,
  Instagram,
  ShieldCheck,
  ShieldAlert,
  Clock3,
  Bot,
  BadgeCheck,
  ScanSearch,
  Play,
  Pause,
  Square,
  Loader2,
  CalendarClock,
  FileBarChart2,
  Shield,
  Globe as GlobeIcon,
} from 'lucide-react';
import { lazy, Suspense } from "react";
import { NarrativeEvolutionPanel } from "../components/NarrativeEvolutionPanel";
import { ClaimDnaPanel } from "../components/ClaimDnaPanel";
import { Sidebar } from '../components/Sidebar';
import { CredibilityGauge } from '../components/CredibilityGauge';
import { NetworkBackground } from '../components/NetworkBackground';
import { useDarkMode } from '../components/DarkModeContext';

import { useLanguage } from '../components/LanguageContext';
import { speechSynthesisLocale } from '../i18n/config';

import {
  analyzeAnomalies,
  analyzeBots,
  analyzeRedditPropagation,
  extractTextFromImage,
  verifyClaim,
  type AnomalyDetectionResponse,
  type BotDetectionResponse,
  type PropagationEvent,
  type RedditEdge,
  type RedditNode,
  type RedditPropagationResponse,
  type RedditTimelineEvent,
  type VerifyClaimResponse
} from '../services/api';
const EvidenceGraphPanel = lazy(() => import("../components/EvidenceGraphPanel").then(m => ({default: m.EvidenceGraphPanel})));


interface Article {
  id: number;
  title: string;
  source: string;
  date: string;
  similarity: number;
  stance?: string;
  url: string;
  logo: string;
}

interface TimelineEvent {
  date: string;
  event: string;
  source: string;
}

interface SpreadTimelineEvent {
  title: string;
  detail: string;
  time: string;
  metric: string;
  dotColor: string;
  lineColor: string;
}

interface GraphLayoutNode {
  id: string;
  label: string;
  x: number;
  y: number;
  size: number;
  isPatientZero: boolean;
  isTopAmplifier: boolean;
}

interface AnimatedCounterProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  duration?: number;
}

interface MetricCardProps {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number | null;
  note: string;
  accent: string;
  glow: string;
  isDarkMode: boolean;
  decimals?: number;
  prefix?: string;
  suffix?: string;
}

interface SpreadTimelinePanelProps {
  eyebrow: string;
  heading: string;
  events: SpreadTimelineEvent[];
  isDarkMode: boolean;
}

function AnimatedCounter({ value, decimals = 0, prefix = '', suffix = '', duration = 1200 }: AnimatedCounterProps) {
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    let frameId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const progress = Math.min((now - startTime) / duration, 1);
      setDisplayValue(value * progress);

      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frameId);
  }, [duration, value]);

  return <>{prefix}{displayValue.toFixed(decimals)}{suffix}</>;
}

function MetricCard({
  icon: Icon,
  label,
  value,
  note,
  accent,
  glow,
  isDarkMode,
  decimals = 0,
  prefix = '',
  suffix = ''
}: MetricCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -4 }}
      className={`relative overflow-hidden rounded-2xl border p-5 transition-all duration-300 ${
        isDarkMode
          ? 'bg-[linear-gradient(180deg,rgba(15,23,42,0.92),rgba(15,23,42,0.72))] border-white/8 backdrop-blur-xl hover:border-white/20'
          : 'bg-white/90 border-[#E2E8F0] backdrop-blur-xl hover:border-[#BFDBFE]'
      }`}
      style={{ 
        boxShadow: `0 0 0 1px rgba(255,255,255,0.03), 0 18px 40px ${glow}`,
        borderColor: 'inherit'
      }}
      onMouseEnter={(e) => {
        const target = e.currentTarget as HTMLDivElement;
        target.style.borderColor = accent;
      }}
      onMouseLeave={(e) => {
        const target = e.currentTarget as HTMLDivElement;
        target.style.borderColor = 'inherit';
      }}
    >
      <div
        className="absolute inset-x-0 top-0 h-px"
        style={{ background: `linear-gradient(90deg, transparent, ${accent}, transparent)` }}
      />
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className={`text-xs uppercase tracking-[0.18em] mb-3 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>{label}</p>
          <p className={`text-3xl mb-1 ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>
            {value == null ? "Unavailable" : <AnimatedCounter value={value} decimals={decimals} prefix={prefix} suffix={suffix} />}
          </p>
          <p className={isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}>{note}</p>
        </div>
        <div
          className="flex h-12 w-12 items-center justify-center rounded-xl"
          style={{ background: `${accent}18`, boxShadow: `0 0 22px ${glow}` }}
        >
          <Icon className="w-5 h-5" style={{ color: accent }} />
        </div>
      </div>
    </motion.div>
  );
}

function SpreadTimelinePanel({ eyebrow, heading, events, isDarkMode }: SpreadTimelinePanelProps) {
  const hasEvents = events.length > 0;

  return (
    <div
      className={`rounded-[28px] border overflow-hidden ${
        isDarkMode ? 'bg-[#111827] border-white/8' : 'bg-white border-[#E2E8F0]'
      }`}
    >
      <div className="p-8 pb-6 border-b border-white/10">
        <p className={`text-xs uppercase tracking-[0.24em] mb-2 ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>{eyebrow}</p>
        <h4 className={`text-lg ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>{heading}</h4>
      </div>

      <div className="p-8 space-y-6">
        {!hasEvents && (
          <div className={`rounded-2xl border p-5 ${isDarkMode ? 'bg-white/5 border-white/8 text-[#94A3B8]' : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#64748B]'}`}>
            Timeline data unavailable.
          </div>
        )}

        {events.map((event, index) => {
          const isLast = index === events.length - 1;

          return (
            <motion.div
              key={`${event.title}-${event.time}`}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.1 + index * 0.08 }}
              className="flex gap-4"
            >
              <div className="relative flex flex-col items-center pt-1">
                <div
                  className="w-4 h-4 rounded-full border-2"
                  style={{
                    backgroundColor: event.dotColor,
                    borderColor: `${event.dotColor}4d`,
                    boxShadow: `0 0 18px ${event.dotColor}66`
                  }}
                />
                {!isLast && (
                  <div
                    className="w-0.5 h-20 mt-2"
                    style={{ background: `linear-gradient(180deg, ${event.lineColor}66, ${event.lineColor}12)` }}
                  />
                )}
              </div>
              <div className={isLast ? '' : 'pb-6'}>
                <p className={`font-semibold ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>{event.title}</p>
                <p className={`text-sm ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>{event.detail}</p>
                <p className={`text-xs mt-2 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>{event.time}{event.metric ? ` � ${event.metric}` : ''}</p>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

export function VerifyClaim() {
  const location = useLocation();
  const navigationState = location.state as { claim?: string; claimText?: string; autoAnalyze?: boolean; source?: string } | null;
  const initialClaim = navigationState?.claim || navigationState?.claimText || '';
  const shouldAutoAnalyze = Boolean((navigationState?.autoAnalyze || navigationState?.source === 'history') && initialClaim.trim());
  const { isDarkMode } = useDarkMode();
  const { t, locale, language } = useLanguage();
  const navigate = useNavigate();

  const [claim, setClaim] = useState(initialClaim);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [ocrText, setOcrText] = useState('');
  const [verificationData, setVerificationData] = useState<VerifyClaimResponse | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analyzedAt, setAnalyzedAt] = useState<Date | null>(null);
  const [lastAnalyzedClaim, setLastAnalyzedClaim] = useState(initialClaim);
  const [activePlatform, setActivePlatform] = useState<'reddit' | 'x' | 'facebook' | 'instagram' | 'news' | null>(null);
  const [redditData, setRedditData] = useState<RedditPropagationResponse | null>(null);
  const [redditAnomalyData, setRedditAnomalyData] = useState<AnomalyDetectionResponse | null>(null);
  const [redditBotData, setRedditBotData] = useState<BotDetectionResponse | null>(null);
  const [verificationSeconds, setVerificationSeconds] = useState<number | null>(null);
  const [redditError, setRedditError] = useState<string | null>(null);
  const [isLoadingReddit, setIsLoadingReddit] = useState(false);
  const [isLoadingRedditInsights, setIsLoadingRedditInsights] = useState(false);
  const [showAllTrustedSources, setShowAllTrustedSources] = useState(false);
  const [showAllSuspiciousSources, setShowAllSuspiciousSources] = useState(false);
  const [ttsStatus, setTtsStatus] = useState<'idle' | 'loading' | 'playing' | 'paused'>('idle');
  const resultsRef = useRef<HTMLDivElement>(null);
  const ttsUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const isSpeechSynthesisSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    setShowAllTrustedSources(false);
    setShowAllSuspiciousSources(false);
  }, [verificationData]);

  const formatTimelineTimestamp = (value?: string | null): string => {
    if (!value) return 'Time unavailable';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return value;
    return parsed.toLocaleString(locale, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  };

  const summarizeTimelineText = (value?: string | null): string => {
    const text = (value || '').replace(/\s+/g, ' ').trim();
    if (!text) return 'Summary unavailable.';
    if (text.length <= 145) return text;
    return `${text.slice(0, 142).trimEnd()}...`;
  };

  const normalizeText = (value: string): string => value.trim().toLowerCase();

  const localizeBackendVerdict = (value?: string | null): string | null => {
    if (!value) return null;
    const normalized = normalizeText(value);
    if (normalized.includes('unsupported') || normalized.includes('likely false') || normalized.includes('unverified') || normalized.includes('false')) {
      return t('verifyVerdictLikelyFalseUnsupported');
    }
    if (normalized.includes('likely true') || normalized.includes('supported') || normalized.includes('verified') || normalized == 'true') {
      return t('verifyVerdictLikelyTrueSupported');
    }
    if (normalized.includes('uncertain') || normalized.includes('mixed')) {
      return t('historyStatusUncertain');
    }
    return value;
  };

  const localizeBackendSummary = (value?: string | null): string | null => {
    if (!value) return null;
    const normalized = normalizeText(value);
    if (normalized.includes('no high-credibility') || normalized.includes('high-similarity news was available')) {
      return t('verifySummaryNoHighCredibility');
    }
    return value;
  };

  const localizeBackendWarning = (value?: string | null): string | null => {
    if (!value) return null;
    if (language !== 'en') {
      return t('verifyWarningGeneric');
    }
    return value;
  };

  const articles: Article[] = verificationData?.sources?.length
    ? verificationData.sources.map((source, index) => {
        const similarityRaw =
          typeof source.semantic_relevance_score === 'number'
            ? source.semantic_relevance_score
            : typeof source.similarity_score === 'number'
              ? source.similarity_score
              : 45;
        const similarity = similarityRaw > 1 ? similarityRaw / 100 : similarityRaw;
        const sourcePublishedDate = source.published_at || source.publishedAt || source.published || source.date;
        let formattedPublishedDate = "Publication date unavailable";

        if (sourcePublishedDate) {
          const parsedPublishedDate = new Date(sourcePublishedDate);
          formattedPublishedDate = Number.isNaN(parsedPublishedDate.getTime())
            ? sourcePublishedDate
            : parsedPublishedDate.toLocaleDateString(locale, { month: 'long', day: 'numeric', year: 'numeric' });
        }

        return {
          id: index + 1,
          title: source.title || source.description || t('verifyEvidenceItem', { index: index + 1 }),
          source: source.source || t('verifyUnknownSource'),
          date: formattedPublishedDate,
          similarity: Math.max(0, Math.min(similarity, 1)),
          stance: source.stance_label,
          url: source.url || '#',
          logo: '📰'
        };
      })
    : [];

  const timeline: TimelineEvent[] = articles.slice(0, 4).map((article) => ({
    date: article.date,
    source: article.source,
    event: article.title,
  }));

  const averageSimilarity = articles.length
    ? Math.round((articles.reduce((total, article) => total + article.similarity, 0) / articles.length) * 100)
    : 0;

  const getAverageMatchMeta = (similarity: number) => {
    if (similarity >= 85) {
      return {
        label: t('verifyAverageFullyMatching'),
        container: 'bg-gradient-to-br from-[#22C55E]/12 to-[#22C55E]/5 border-[#22C55E]/20',
        title: isDarkMode ? 'text-[#86EFAC]' : 'text-[#166534]',
        value: isDarkMode ? 'text-[#F0FDF4]' : 'text-[#14532D]'
      };
    }

    if (similarity >= 70) {
      return {
        label: t('verifyAverageMostlyMatching'),
        container: 'bg-gradient-to-br from-[#FBBF24]/12 to-[#FBBF24]/5 border-[#FBBF24]/20',
        title: isDarkMode ? 'text-[#FDE68A]' : 'text-[#A16207]',
        value: isDarkMode ? 'text-[#FFFBEB]' : 'text-[#854D0E]'
      };
    }

    if (similarity >= 40) {
      return {
        label: t('verifyAveragePartiallyMatching'),
        container: 'bg-gradient-to-br from-[#F97316]/12 to-[#F97316]/5 border-[#F97316]/20',
        title: isDarkMode ? 'text-[#FDBA74]' : 'text-[#C2410C]',
        value: isDarkMode ? 'text-[#FFF7ED]' : 'text-[#9A3412]'
      };
    }

    return {
      label: t('verifyAverageNotMatching'),
      container: 'bg-gradient-to-br from-[#EF4444]/12 to-[#EF4444]/5 border-[#EF4444]/20',
      title: isDarkMode ? 'text-[#FCA5A5]' : 'text-[#B91C1C]',
      value: isDarkMode ? 'text-[#FEF2F2]' : 'text-[#7F1D1D]'
    };
  };

  const getSimilarityMeta = (similarity: number) => {
    if (similarity >= 0.75) {
      return {
        label: t('verifyStrongMatch'),
        color: '#22C55E',
        background: isDarkMode ? 'bg-[#052E1A]' : 'bg-[#DCFCE7]',
        text: isDarkMode ? 'text-[#4ADE80]' : 'text-[#15803D]'
      };
    }

    if (similarity >= 0.5) {
      return {
        label: t('verifyModerateMatch'),
        color: '#FBBF24',
        background: isDarkMode ? 'bg-[#3B2F08]' : 'bg-[#FEF3C7]',
        text: isDarkMode ? 'text-[#FCD34D]' : 'text-[#B45309]'
      };
    }

    return {
      label: t('verifyWeakMatch'),
      color: '#EF4444',
      background: isDarkMode ? 'bg-[#3F0D15]' : 'bg-[#FEE2E2]',
      text: isDarkMode ? 'text-[#F87171]' : 'text-[#B91C1C]'
    };
  };

  const analyzedTimestamp = new Intl.DateTimeFormat(locale, {
    dateStyle: 'long',
    timeStyle: 'short'
  }).format(analyzedAt || new Date());

  const rawScore = verificationData?.credibility_score;
  const credibilityScore = typeof rawScore === 'number' && Number.isFinite(rawScore) ? Math.round(rawScore) : null;
  const resultState = verificationData?.verification_result;
  const isSupported = resultState === 'true';
  const isContradicted = resultState === 'false';

  const trustedSources = articles.filter((article) => article.stance === "supports");
  const suspiciousSources = articles.filter((article) => article.stance === "contradicts");
  const visibleTrustedSources = showAllTrustedSources ? trustedSources : trustedSources.slice(0, 3);
  const visibleSuspiciousSources = showAllSuspiciousSources ? suspiciousSources : suspiciousSources.slice(0, 3);
  const verdictLabel = verificationData?.verdict || "Verdict unavailable";
  const verificationVerdict = {
    label: verdictLabel,
    status: resultState === 'unavailable' ? "Evidence provider unavailable" : verificationData?.status === 'found' ? "Cached evidence (recent)" : "Evidence evaluated",
    accent: isSupported ? '#22C55E' : isContradicted ? '#EF4444' : '#F59E0B',
    badge: isSupported || isContradicted ? "Heuristic evidence assessment" : "Further verification needed",
  };
  const trustIndicators = [
    { icon: ScanSearch, label: "Retrieved evidence", accent: '#22D3EE' },
  ];

  const metricCards = [
    {
      icon: ShieldCheck,
      label: 'Supporting snippets',
      value: trustedSources.length,
      note: t('verifyLiveEvidenceBackend'),
      accent: '#22C55E',
      glow: 'rgba(34,197,94,0.18)'
    },
    {
      icon: ShieldAlert,
      label: 'Contradicting snippets',
      value: suspiciousSources.length,
      note: t('verifyNeedsAdditionalVerification'),
      accent: '#EF4444',
      glow: 'rgba(239,68,68,0.18)'
    },
    {
      icon: Clock3,
      label: t('verifyVerificationTime'),
      value: verificationSeconds ?? 0,
      decimals: 1,
      suffix: 's',
      note: verificationData?.status === 'found' ? t('verifyServedCacheHistory') : t('verifyFullBackendPipeline'),
      accent: '#22D3EE',
      glow: 'rgba(34,211,238,0.18)'
    },
    {
      icon: Bot,
      label: 'Evidence support index',
      value: credibilityScore,
      suffix: '%',
      note: 'Heuristic directional evidence, not a probability',
      accent: '#3B82F6',
      glow: 'rgba(59,130,246,0.18)'
    }
  ];

  const summaryText = localizeBackendSummary(verificationData?.summary) || "No evidence summary available.";
  const summaryParts = summaryText.split(/(?<=[.!?।])\s+/).filter(Boolean);

  const explanationPoints = [
    {
      title: t('verifySystemSummaryInsight'),
      body: summaryParts[0] || summaryText
    },
    {
      title: t('verifyCrossSourceConsistency'),
      body: summaryParts[1] || 'No additional conclusion available.'
    },
    {
      title: t('verifyConflictingEvidenceCheck'),
      body: summaryParts[2] || 'Review source snippets for possible contradictions.'
    }
  ];

  const redditNodes: RedditNode[] = redditData?.nodes
    ?? redditData?.analysis.nodes
    ?? redditData?.analysis.graph?.nodes?.map((nodeId) => ({ id: nodeId, label: nodeId }))
    ?? [];
  const redditEdges: RedditEdge[] = redditData?.edges ?? redditData?.analysis.edges ?? redditData?.analysis.graph?.edges ?? [];
  const redditSpreadNodes = redditNodes.length || redditData?.analysis.spread_nodes || 0;
  const redditEventsCount = redditData?.events_captured ?? redditData?.analysis.events_captured ?? redditData?.events_count ?? 0;
  const redditPatientZero = redditData?.earliest_observed?.user_id ?? redditData?.analysis.earliest_observed?.user_id ?? null;
  const redditTopAmplifier = redditData?.top_amplifier ?? redditData?.analysis.top_amplifier ?? redditData?.analysis.super_spreader ?? null;
  const redditEvents = redditData?.events ?? [];
  const redditTimelinePayload: RedditTimelineEvent[] = redditData?.timeline ?? redditData?.analysis.timeline ?? [];
  const redditAnomalies = redditAnomalyData?.anomalies ?? [];
  const suspiciousAccounts = redditBotData?.suspicious_accounts ?? [];
  const coordinatedClusters = redditBotData?.clusters ?? [];
  const redditPatientZeroLabel = isLoadingReddit ? t('verifyAnalyzingRedditThreads') : (redditPatientZero || 'Pending backend data');
  const redditTopAmplifierLabel = isLoadingReddit ? t('verifyMeasuringAmplification') : (redditTopAmplifier || 'Pending backend data');
  const redditEventsCapturedLabel = isLoadingReddit ? t('verifyLoading') : (redditEventsCount > 0 ? String(redditEventsCount) : 'Pending backend data');
  const redditTimelineSourceEvents = [...redditEvents].sort((a, b) => {
    const left = a.timestamp ? new Date(a.timestamp).getTime() : 0;
    const right = b.timestamp ? new Date(b.timestamp).getTime() : 0;
    return left - right;
  });
  const redditTimelineEvents: SpreadTimelineEvent[] = redditTimelinePayload.map((event, index) => {
    const sourceEvent = redditTimelineSourceEvents[index];
    const username = event.username || event.title || sourceEvent?.user_id || `Event ${index + 1}`;
    const summary = event.summary || summarizeTimelineText(event.detail || sourceEvent?.claim_text);
    const metadata = event.subreddit
      ? `r/${event.subreddit}`
      : sourceEvent?.subreddit
        ? `r/${sourceEvent.subreddit}`
        : event.metadata
          ? event.metadata
          : sourceEvent?.domain || event.metric || '';

    return {
      title: username,
      detail: summary,
      time: formatTimelineTimestamp(event.time || sourceEvent?.timestamp),
      metric: metadata,
      dotColor: event.dot_color || '#FF8A5B',
      lineColor: event.line_color || '#FF8A5B'
    };
  });
  const redditCenterNodeId = redditNodes.find((node) => node.is_earliest_observed)?.id ?? redditNodes[0]?.id ?? null;
  const redditOrbitNodeIds = redditNodes
    .filter((node) => node.id !== redditCenterNodeId)
    .map((node) => node.id);
  const redditGraphNodes: GraphLayoutNode[] = redditNodes.map((node) => {
    const isCenter = node.id === redditCenterNodeId;
    if (isCenter) {
      return {
        id: node.id,
        label: node.label || node.id,
        x: 50,
        y: 50,
        size: 34,
        isPatientZero: Boolean(node.is_earliest_observed),
        isTopAmplifier: Boolean(node.is_top_amplifier)
      };
    }

    const orbitIndex = Math.max(redditOrbitNodeIds.indexOf(node.id), 0);
    const orbitTotal = Math.max(redditOrbitNodeIds.length, 1);
    const angle = (orbitIndex / orbitTotal) * Math.PI * 2 - Math.PI / 2;
    const radius = 28 + ((orbitIndex % 3) * 7);
    return {
      id: node.id,
      label: node.label || node.id,
      x: 50 + (Math.cos(angle) * radius),
      y: 50 + (Math.sin(angle) * radius),
      size: node.is_top_amplifier ? 26 : 22,
      isPatientZero: Boolean(node.is_earliest_observed),
      isTopAmplifier: Boolean(node.is_top_amplifier)
    };
  });
  const redditGraphNodeMap = new Map(redditGraphNodes.map((node) => [node.id, node]));

  const getAnomalyTypeLabel = (type: string) => {
    switch (type) {
      case 'burst_posting':
        return 'Burst Posting';
      case 'synchronized_activity':
        return 'Synchronized Activity';
      case 'domain_amplification':
        return 'Domain Amplification';
      default:
        return type.replace(/_/g, ' ');
    }
  };

  const getSeverityStyles = (severity: 'low' | 'medium' | 'high') => {
    if (severity === 'high') {
      return {
        border: 'border-[#EF4444]/25',
        pill: 'border-[#EF4444]/30 bg-[#EF4444]/12 text-[#FCA5A5]',
        score: '#EF4444',
      };
    }

    if (severity === 'medium') {
      return {
        border: 'border-[#F59E0B]/25',
        pill: 'border-[#F59E0B]/30 bg-[#F59E0B]/12 text-[#FCD34D]',
        score: '#F59E0B',
      };
    }

    return {
      border: 'border-[#22C55E]/25',
      pill: 'border-[#22C55E]/30 bg-[#22C55E]/12 text-[#86EFAC]',
      score: '#22C55E',
    };
  };

  const getRiskStyles = (riskLevel: 'low' | 'moderate' | 'high') => {
    if (riskLevel === 'high') {
      return {
        border: 'border-[#EF4444]/25',
        pill: 'border-[#EF4444]/30 bg-[#EF4444]/12 text-[#FCA5A5]',
        score: '#EF4444',
      };
    }

    if (riskLevel === 'moderate') {
      return {
        border: 'border-[#F59E0B]/25',
        pill: 'border-[#F59E0B]/30 bg-[#F59E0B]/12 text-[#FCD34D]',
        score: '#F59E0B',
      };
    }

    return {
      border: 'border-[#22C55E]/25',
      pill: 'border-[#22C55E]/30 bg-[#22C55E]/12 text-[#86EFAC]',
      score: '#22C55E',
    };
  };


  const platformSpreadTimelines = {
    reddit: { eyebrow: "Observed narrative timeline", heading: "Collected events", events: redditTimelineEvents },
  };
  const explanationHeadline = verdictLabel;
  const practicalTakeaway = "Treat automated snippet analysis as an investigative lead. Read the source evidence before drawing conclusions.";

  const aiSummarySpeechText = `${explanationHeadline}. ${summaryText}. ${practicalTakeaway}`;

  const stopTts = () => {
    if (!isSpeechSynthesisSupported) return;
    window.speechSynthesis.cancel();
    ttsUtteranceRef.current = null;
    setTtsStatus('idle');
  };

  const playSummaryTts = () => {
    if (!isSpeechSynthesisSupported) return;
    if (!aiSummarySpeechText.trim()) return;

    window.speechSynthesis.cancel();
    setTtsStatus('loading');

    const utterance = new SpeechSynthesisUtterance(aiSummarySpeechText);
    utterance.lang = speechSynthesisLocale(language);
    utterance.rate = 1;
    utterance.pitch = 1;
    utterance.volume = 1;

    utterance.onstart = () => setTtsStatus('playing');
    utterance.onpause = () => setTtsStatus('paused');
    utterance.onresume = () => setTtsStatus('playing');
    utterance.onend = () => {
      ttsUtteranceRef.current = null;
      setTtsStatus('idle');
    };
    utterance.onerror = () => {
      ttsUtteranceRef.current = null;
      setTtsStatus('idle');
    };

    ttsUtteranceRef.current = utterance;
    window.speechSynthesis.speak(utterance);
  };

  const pauseTts = () => {
    if (!isSpeechSynthesisSupported) return;
    if (!window.speechSynthesis.speaking) return;
    window.speechSynthesis.pause();
    setTtsStatus('paused');
  };

  const resumeTts = () => {
    if (!isSpeechSynthesisSupported) return;
    window.speechSynthesis.resume();
    setTtsStatus('playing');
  };

  const hasPendingClaimChanges = Boolean(showResults && lastAnalyzedClaim.trim() && claim.trim() !== lastAnalyzedClaim.trim());



  const runClaimVerification = async (claimText: string) => {
    const normalizedClaim = claimText.trim();
    if (!normalizedClaim) return;

    const startedAt = performance.now();
    setVerificationSeconds(null);
    setIsAnalyzing(true);
    setShowResults(false);
    setAnalysisError(null);
    setActivePlatform(null);
    setRedditData(null);
    setRedditAnomalyData(null);
    setRedditBotData(null);
    setRedditError(null);

    try {
      const response = await verifyClaim(normalizedClaim, language);
      setVerificationSeconds((performance.now() - startedAt) / 1000);
      setVerificationData(response);
      setAnalyzedAt(new Date());
      setLastAnalyzedClaim(normalizedClaim);
      setShowResults(true);
    } catch (error) {
      setAnalysisError(t('verifyBackendError'));
      setShowResults(false);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAnalyze = async () => {
    await runClaimVerification(claim);
  };

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file) return;

    try {
      const imageData = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (loadEvent) => {
          const result = loadEvent.target?.result;
          if (typeof result === 'string') {
            resolve(result);
            return;
          }

          reject(new Error('Failed to read the uploaded image.'));
        };
        reader.onerror = () => reject(new Error('Failed to read the uploaded image.'));
        reader.readAsDataURL(file);
      });

      setUploadedImage(imageData);
      setAnalysisError(null);
      setOcrText('');

      const response = await extractTextFromImage({
        imageData,
        contentType: file.type || 'image/png',
      });
      const extractedClaim = response.text.trim();

      if (!extractedClaim) {
        throw new Error('No claim text could be extracted from the image.');
      }

      setOcrText(extractedClaim);
      setClaim(extractedClaim);
      await runClaimVerification(extractedClaim);
    } catch (error) {
      setAnalysisError(error instanceof Error ? error.message : 'Failed to extract text from the image.');
      setShowResults(false);
    } finally {
      event.target.value = '';
    }
  };

  const handleClaimKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey) return;

    event.preventDefault();

    if (!isAnalyzing && claim.trim()) {
      void handleAnalyze();
    }
  };

  const loadRedditInsights = async (events: PropagationEvent[], _claimText: string) => {
    if (!events.length) {
      setRedditAnomalyData(null);
      setRedditBotData(null);
      return;
    }
    setIsLoadingRedditInsights(true);
    try {
      const [anomalyResult, botResult] = await Promise.allSettled([analyzeAnomalies(events), analyzeBots(events)]);
      setRedditAnomalyData(anomalyResult.status === 'fulfilled' ? anomalyResult.value : null);
      setRedditBotData(botResult.status === 'fulfilled' ? botResult.value : null);
    } finally {
      setIsLoadingRedditInsights(false);
    }
  };

  const handleOpenPlatform = async (platform: 'reddit' | 'x' | 'facebook' | 'instagram' | 'news') => {
    setActivePlatform(activePlatform === platform ? null : platform);

    if (activePlatform === platform) return;

    if (platform === 'reddit' && !lastAnalyzedClaim.trim()) return;

    if (platform === 'reddit' && !isLoadingReddit && !redditData) {
      setIsLoadingReddit(true);
      setRedditError(null);
      setRedditAnomalyData(null);
      setRedditBotData(null);
      try {
        const response = await analyzeRedditPropagation({
          include_evolution: true,
          query: lastAnalyzedClaim.trim(),
          limit: 10,
          include_comments: true,
          comments_per_post: 5,
        });
        setRedditData(response);
        await loadRedditInsights(response.events ?? [], lastAnalyzedClaim.trim());
      } catch (error) {
        setRedditError(error instanceof Error ? error.message : 'Failed to analyze Reddit propagation.');
        setRedditAnomalyData(null);
        setRedditBotData(null);
      } finally {
        setIsLoadingReddit(false);
      }
    } else if (platform === 'reddit' && redditData && !redditAnomalyData && !redditBotData && !isLoadingRedditInsights) {
      void loadRedditInsights(redditData.events ?? [], lastAnalyzedClaim.trim());
    }
  };

  useEffect(() => {
    if (!shouldAutoAnalyze) return;

    void handleAnalyze();
  }, [shouldAutoAnalyze]);

  useEffect(() => {
    if (!showResults) return;
    const frame = window.requestAnimationFrame(() => {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [showResults]);

  useEffect(() => {
    return () => {
      if (!isSpeechSynthesisSupported) return;
      window.speechSynthesis.cancel();
    };
  }, [isSpeechSynthesisSupported]);

  useEffect(() => {
    if (ttsStatus === 'playing' || ttsStatus === 'paused') {
      stopTts();
    }
  }, [language, aiSummarySpeechText]);

  return (
    <div className={`min-h-screen transition-colors ${isDarkMode ? 'bg-[#0F172A]' : 'bg-[#F8FAFC]'}`}>
      <Sidebar />

      <div className="ml-64 p-8">
        <div className="max-w-6xl mx-auto">
          {/* Header */}
          <div className="mb-8">
            <h1 className={`text-3xl mb-2 flex items-center gap-3 ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>
              <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${isDarkMode ? 'bg-[#1E293B] text-[#22D3EE]' : 'bg-[#EFF6FF] text-[#2563EB]'}`}>
                <ScanSearch className="w-5 h-5" />
              </span>
              {t('verifyTitle')}
            </h1>
            <p className={isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}>{t('verifySubtitle')}</p>
          </div>

          {/* Input Section */}
          <div className={`relative mb-8 overflow-hidden rounded-3xl border p-6 sm:p-8 transition-colors ${
            isDarkMode
              ? 'bg-[radial-gradient(circle_at_top_right,rgba(59,130,246,0.16),transparent_42%),linear-gradient(135deg,rgba(9,16,34,0.98),rgba(21,32,52,0.95))] border-white/10 shadow-[0_28px_80px_rgba(2,6,23,0.5)]'
              : 'bg-[radial-gradient(circle_at_top_right,rgba(59,130,246,0.12),transparent_42%),linear-gradient(180deg,#FFFFFF,#F8FAFC)] border-[#E2E8F0] shadow-[0_16px_45px_rgba(15,23,42,0.09)]'
          }`}>
            <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-[#3B82F6]/14 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-16 -left-16 h-56 w-56 rounded-full bg-[#22D3EE]/10 blur-3xl" />
            <div className="pointer-events-none absolute left-0 top-0 h-px w-full bg-[linear-gradient(90deg,transparent,#22D3EE,transparent)] opacity-40" />

            <div className="relative space-y-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className={`text-[20px] font-semibold uppercase tracking-[0.12em] flex items-center gap-2 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>
                    <span className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${isDarkMode ? 'bg-[#1E293B] text-[#22D3EE]' : 'bg-[#EFF6FF] text-[#2563EB]'}`}>
                      <ShieldCheck className="w-4 h-4" />
                    </span>
                    {t('verifyCredibilityVisualization')}
                  </p>
                </div>
                <div className={`rounded-full border px-3 py-1 text-xs ${isDarkMode ? 'border-white/10 bg-white/5 text-[#93C5FD]' : 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]'}`}>
                  {t('verifyFactCheckAssistant')}
                </div>
              </div>

              <div className={`rounded-2xl border p-3 ${isDarkMode ? 'bg-[#0A1226]/90 border-[#1E293B]' : 'bg-white/95 border-[#E2E8F0]'}`}>
                <label className={`mb-2 block text-xs font-semibold uppercase tracking-[0.14em] ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>{t('verifyClaimToVerify')}</label>
                <p className="mb-2 text-xs text-slate-500">Do not submit personal or confidential information. Verification may send the claim to external providers. Shared demo history is available only when enabled by the operator.</p>
                <textarea
                  value={claim}
                  onChange={(e) => setClaim(e.target.value)}
                  onKeyDown={handleClaimKeyDown}
                  placeholder={t('verifyClaimPlaceholder')}
                  className={`w-full resize-none rounded-xl border px-4 py-4 text-[15px] leading-relaxed outline-none transition-all focus:border-[#3B82F6] focus:ring-2 focus:ring-[#3B82F6]/20 ${
                    isDarkMode
                      ? 'bg-[#0B1120] border-[#1E293B] text-white placeholder:text-[#475569] focus:bg-[#0D1526]'
                      : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#0F172A] placeholder:text-[#94A3B8]'
                  }`}
                  rows={4}
                />
                <p className={`mt-2 text-xs ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>
                  {t('verifyEnterHint')}
                </p>
              </div>

              {hasPendingClaimChanges && !isAnalyzing && (
                <div className={`rounded-xl border px-4 py-3 text-sm ${
                  isDarkMode
                    ? 'border-[#22D3EE]/25 bg-[#22D3EE]/10 text-[#BAE6FD]'
                    : 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]'
                }`}>
                  {t('verifyPendingChanges')}
                </div>
              )}

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <button
                  onClick={() => void handleAnalyze()}
                  disabled={isAnalyzing || !claim.trim()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#3B82F6] to-[#22D3EE] px-6 py-3 font-medium text-white transition-all hover:scale-[1.01] hover:shadow-lg hover:shadow-[#3B82F6]/30 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100 disabled:hover:shadow-none sm:w-auto"
                >
                  {isAnalyzing ? (
                    <>
                      <div className="h-5 w-5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                      <span>{t('verifyAnalyzing')}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-5 w-5" />
                      <span>{t('verifyAnalyzeClaim')}</span>
                      <ArrowRight className="h-5 w-5" />
                    </>
                  )}
                </button>

                <div className={`hidden text-sm sm:block ${isDarkMode ? 'text-[#475569]' : 'text-[#CBD5E1]'}`}>{t('verifyOr')}</div>

                <label className={`inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border px-5 py-3 font-medium transition-all hover:border-[#3B82F6] hover:text-[#3B82F6] sm:w-auto ${
                  isDarkMode
                    ? 'border-[#1E293B] bg-[#0B1120] text-[#64748B] hover:bg-[#0D1526]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] hover:bg-white'
                }`}>
                  <Upload className="h-4 w-4" />
                  <span>{t('verifyUploadImage')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {analysisError && (
                <div className="mt-4 rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-3 text-sm text-[#FCA5A5]">
                  {analysisError}
                </div>
              )}

              {verificationData?.warning && (
                <div className="mt-4 rounded-xl border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-4 py-3 text-sm text-[#FCD34D]">
                  {localizeBackendWarning(verificationData.warning)}
                </div>
              )}
            </div>
          </div>

          {/* Results */}
          {showResults && (
            <motion.div
              id="verification-results"
              ref={resultsRef}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
            >
              {/* Credibility Score */}
              <div className={`relative overflow-hidden rounded-[28px] border p-8 shadow-sm transition-colors ${
                isDarkMode
                  ? 'bg-[radial-gradient(circle_at_top_right,rgba(34,211,238,0.12),transparent_28%),linear-gradient(180deg,rgba(15,23,42,0.96),rgba(30,41,59,0.92))] border-white/8 shadow-[0_28px_80px_rgba(2,6,23,0.5)]'
                  : 'bg-white border-[#E2E8F0]'
              }`}>
                <div className="absolute -right-20 top-0 h-64 w-64 rounded-full bg-[#22D3EE]/10 blur-3xl" />
                <div className="absolute left-0 top-0 h-px w-full bg-[linear-gradient(90deg,transparent,#FACC15,transparent)] opacity-70" />

                <div className="relative space-y-4">
                  {/* Top Strip */}
                  <div className="grid grid-cols-1 xl:grid-cols-[1.15fr,0.85fr] gap-4 items-start">
                    <div className={`rounded-2xl border px-4 py-3 ${
                      isDarkMode ? 'border-white/8 bg-white/[0.04]' : 'border-[#E2E8F0] bg-white'
                    }`}>
                      <div className="flex items-center gap-2 mb-2">
                        <div className="inline-flex items-center gap-1.5 rounded-full border border-[#22D3EE]/25 bg-[#22D3EE]/10 px-2.5 py-1">
                          <Sparkles className="w-3.5 h-3.5 text-[#22D3EE]" />
                          <span className="text-[11px] text-[#22D3EE]">{t('verifyAiDashboardLabel')}</span>
                        </div>
                      </div>
                      <div className="flex flex-col gap-1">
                        <h2 className={`text-xl leading-tight ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>{t('verifyResultTitle')}</h2>
                        <p className={`text-xs leading-relaxed ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>
                          {t('verifyResultSubtitle')}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 xl:justify-end">
                      {trustIndicators.map((indicator) => {
                        const Icon = indicator.icon;

                        return (
                          <div
                            key={indicator.label}
                            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs backdrop-blur-md transition-all duration-200 hover:translate-y-[-1px] hover:bg-white/[0.08]"
                            style={{ boxShadow: `0 0 10px ${indicator.accent}10` }}
                          >
                            <Icon className="w-3.5 h-3.5" style={{ color: indicator.accent }} />
                            <span className={isDarkMode ? 'text-[#E2E8F0]' : 'text-[#0F172A]'}>{indicator.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Claim + Backend Status */}
                  <div className={`rounded-2xl border p-4 ${
                    isDarkMode
                      ? 'bg-white/[0.03] border-white/8 backdrop-blur-sm'
                      : 'bg-[#F8FAFC] border-[#E2E8F0]'
                  }`}>
                    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                      <div className="min-w-0">
                        <p className={`text-[11px] uppercase tracking-[0.16em] mb-1 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>{t('verifyAnalyzedClaim')}</p>
                        <p className={`text-base leading-snug truncate lg:whitespace-normal ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>{lastAnalyzedClaim || claim}</p>
                      </div>

                      <div className={`rounded-xl border px-3 py-2 ${
                        isDarkMode ? 'border-white/10 bg-[#0B1120]/60' : 'border-[#CBD5E1] bg-white'
                      }`}>
                        <div className="flex items-center gap-3">
                          <div>
                            <div className="flex items-center gap-1.5 mb-1">
                              <span className="relative flex h-2 w-2">
                                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#22C55E] opacity-60"></span>
                                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#22C55E]"></span>
                              </span>
                              <p className={`text-xs ${isDarkMode ? 'text-[#22C55E]' : 'text-[#16A34A]'}`}>{verificationVerdict.status}</p>
                            </div>
                            <div className={`flex items-center gap-1 text-xs ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>
                              <CalendarClock className="w-3 h-3" />
                              <span>{analyzedTimestamp}</span>
                            </div>
                          </div>
                          <div
                            className="inline-flex items-center rounded-full border px-2 py-1 text-[11px]"
                            style={{ borderColor: `${verificationVerdict.accent}44`, color: verificationVerdict.accent, backgroundColor: `${verificationVerdict.accent}14` }}
                          >
                            {verificationVerdict.badge}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Shield + Insights Board */}
                  <div className={`rounded-2xl border p-5 ${
                    isDarkMode
                      ? 'bg-[linear-gradient(180deg,rgba(8,15,31,0.90),rgba(17,24,39,0.86))] border-white/8 backdrop-blur-xl'
                      : 'bg-[#F8FAFC] border-[#E2E8F0]'
                  }`}>
                    <div className="flex flex-col lg:flex-row gap-5 items-start">
                      <div className="w-full lg:w-[36%] lg:pr-4 lg:border-r lg:border-white/10">
                        <div className="mb-4">
                          <p className={`text-[11px] uppercase tracking-[0.16em] mb-1 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>{t('verifyCredibilityVisualization')}</p>
                          <h2 className={`text-base ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>Evidence support index</h2>
                        </div>
                        <div className="flex items-center justify-center">
                          {credibilityScore === null ? <div className='py-12 text-center text-[#94A3B8]'>No evidence index available</div> : <CredibilityGauge score={credibilityScore} isDarkMode={isDarkMode} />}
                        </div>
                      </div>

                      <div className="w-full lg:w-[64%] space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-[0.42fr,0.58fr] gap-3">
                          <div className="rounded-xl border border-white/8 bg-white/[0.05] p-3 backdrop-blur-md transition-colors duration-200 hover:bg-white/[0.08]">
                            <p className={`text-[11px] uppercase tracking-[0.15em] mb-1 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>{t('verifyVerdictLabel')}</p>
                            <p className="text-lg leading-tight" style={{ color: verificationVerdict.accent }}>{verificationVerdict.label}</p>
                          </div>

                          <div className="rounded-xl border border-white/8 bg-white/[0.05] p-3 backdrop-blur-md transition-colors duration-200 hover:bg-white/[0.08]">
                            <p className={`text-[11px] uppercase tracking-[0.15em] mb-1 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>{t('verifyPrimarySignal')}</p>
                            <p className={`text-sm leading-snug ${isDarkMode ? 'text-[#CBD5E1]' : 'text-[#475569]'}`}>{summaryParts[0] || t('verifyPrimarySignalFallback')}</p>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {metricCards.map((metric) => (
                            <MetricCard
                              key={metric.label}
                              icon={metric.icon}
                              label={metric.label}
                              value={metric.value}
                              note={metric.note}
                              accent={metric.accent}
                              glow={metric.glow}
                              isDarkMode={isDarkMode}
                              decimals={metric.decimals}
                              prefix={metric.prefix}
                              suffix={metric.suffix}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* AI Explanation */}
              <div className={`rounded-2xl border p-6 ${isDarkMode ? 'bg-[#111827] border-white/8' : 'bg-white border-[#E2E8F0]'}`}>
                <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#3B82F6] to-[#22D3EE]">
                      <Bot className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <p className={`text-xs uppercase tracking-[0.18em] ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>{t('verifyExplanationSummary')}</p>
                      <h2 className={isDarkMode ? 'text-white' : 'text-[#0F172A]'}>{t('verifyAiExplanation')}</h2>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={playSummaryTts}
                      disabled={!isSpeechSynthesisSupported || ttsStatus === 'loading' || ttsStatus === 'playing'}
                      aria-label={t('verifyTtsPlay')}
                      title={!isSpeechSynthesisSupported ? t('verifyTtsNotSupported') : t('verifyTtsPlay')}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                        isDarkMode
                          ? 'border-[#334155] bg-[#0F172A] text-[#93C5FD] hover:border-[#3B82F6] disabled:opacity-50 disabled:cursor-not-allowed'
                          : 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] hover:border-[#60A5FA] disabled:opacity-50 disabled:cursor-not-allowed'
                      }`}
                    >
                      {ttsStatus === 'loading' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                      <span>{t('verifyTtsPlay')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={ttsStatus === 'paused' ? resumeTts : pauseTts}
                      disabled={ttsStatus !== 'playing' && ttsStatus !== 'paused'}
                      aria-label={ttsStatus === 'paused' ? t('verifyTtsResume') : t('verifyTtsPause')}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                        isDarkMode
                          ? 'border-[#334155] bg-[#0F172A] text-[#93C5FD] hover:border-[#3B82F6] disabled:opacity-50 disabled:cursor-not-allowed'
                          : 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] hover:border-[#60A5FA] disabled:opacity-50 disabled:cursor-not-allowed'
                      }`}
                    >
                      {ttsStatus === 'paused' ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                      <span>{ttsStatus === 'paused' ? t('verifyTtsResume') : t('verifyTtsPause')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={stopTts}
                      disabled={ttsStatus === 'idle'}
                      aria-label={t('verifyTtsStop')}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                        isDarkMode
                          ? 'border-[#334155] bg-[#0F172A] text-[#FCA5A5] hover:border-[#EF4444] disabled:opacity-50 disabled:cursor-not-allowed'
                          : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] hover:border-[#EF4444] disabled:opacity-50 disabled:cursor-not-allowed'
                      }`}
                    >
                      <Square className="h-3.5 w-3.5" />
                      <span>{t('verifyTtsStop')}</span>
                    </button>

                    {(ttsStatus === 'playing' || ttsStatus === 'loading') && (
                      <span className={`text-xs ${isDarkMode ? 'text-[#93C5FD]' : 'text-[#1D4ED8]'}`} role="status" aria-live="polite">
                        {ttsStatus === 'loading' ? t('verifyTtsLoading') : t('verifyTtsSpeakingSummary')}
                      </span>
                    )}
                  </div>
                </div>
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-2xl border border-[#22D3EE]/15 bg-gradient-to-br from-[#3B82F6]/10 to-[#22D3EE]/5 p-5"
                >
                  <div className="space-y-4">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <div>
                        <p className={`text-xs uppercase tracking-[0.18em] mb-2 ${isDarkMode ? 'text-[#93C5FD]' : 'text-[#1D4ED8]'}`}>{t('verifyAiVerdict')}</p>
                        <h3 className={`text-lg ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>
                          {explanationHeadline}
                        </h3>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <span className="inline-flex items-center rounded-full border border-[#F59E0B]/20 bg-[#F59E0B]/10 px-3 py-1 text-xs text-[#F59E0B]">{credibilityScore === null ? 'Evidence index unavailable' : `Evidence support index: ${credibilityScore}%`}</span>
                        <span
                          className="inline-flex items-center rounded-full border px-3 py-1 text-xs"
                          style={{ borderColor: `${verificationVerdict.accent}33`, color: verificationVerdict.accent, backgroundColor: `${verificationVerdict.accent}18` }}
                        >
                          {t('verifyVerdictBadge', { verdict: verificationVerdict.label })}
                        </span>
                        <span className="inline-flex items-center rounded-full border border-[#22C55E]/20 bg-[#22C55E]/10 px-3 py-1 text-xs text-[#22C55E]">{trustedSources.length} supporting snippets</span>
                        <span className="inline-flex items-center rounded-full border border-[#EF4444]/20 bg-[#EF4444]/10 px-3 py-1 text-xs text-[#EF4444]">{suspiciousSources.length} contradicting snippets</span>
                      </div>
                    </div>

                    <p className={`leading-relaxed ${isDarkMode ? 'text-[#CBD5E1]' : 'text-[#475569]'}`}>
                      {summaryText}
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {explanationPoints.map((point) => (
                        <div
                          key={point.title}
                          className={`rounded-xl border p-4 ${isDarkMode ? 'bg-white/5 border-white/8' : 'bg-white/80 border-[#E2E8F0]'}`}
                        >
                          <p className={`mb-2 ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>{point.title}</p>
                          <p className={`text-sm leading-relaxed ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>{point.body}</p>
                        </div>
                      ))}
                    </div>

                    <p className={`leading-relaxed ${isDarkMode ? 'text-[#CBD5E1]' : 'text-[#475569]'}`}>
                      {practicalTakeaway}
                    </p>
                  </div>
                </motion.div>
              </div>

              {verificationData?.evidence_graph && <Suspense fallback={<p className="text-sm text-slate-500">Loading evidence graph…</p>}><EvidenceGraphPanel graph={verificationData.evidence_graph} isDarkMode={isDarkMode} /></Suspense>}
              {/* Evidence Articles */}
              <div className={`rounded-2xl border p-8 shadow-sm transition-colors ${
                isDarkMode
                  ? 'bg-[linear-gradient(180deg,rgba(15,23,42,0.96),rgba(15,23,42,0.84))] border-white/8'
                  : 'bg-white border-[#E2E8F0]'
              }`}>
                <div className="flex flex-col gap-3 mb-6 lg:flex-row lg:items-end lg:justify-between">
                  <div>
                    <p className={`text-xs uppercase tracking-[0.18em] mb-2 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>{t('verifyEvidenceSources')}</p>
                    <h2 className={`text-xl ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>{t('verifySourceIntelligenceBreakdown')}</h2>
                  </div>
                  <p className={isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}>{t('verifyEvidenceSplitHint')}</p>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                  <div className={`rounded-2xl border p-6 ${isDarkMode ? 'bg-[#0B1120]/80 border-[#22C55E]/20' : 'bg-[#F8FAFC] border-[#BBF7D0]'}`}>
                    <div className="flex items-center justify-between mb-5">
                      <div>
                        <p className="text-sm text-[#22C55E]">{'Supporting evidence snippets'}</p>
                        <p className={isDarkMode ? 'text-white' : 'text-[#0F172A]'}>{trustedSources.length} supporting snippets</p>
                      </div>
                      <ShieldCheck className="w-5 h-5 text-[#22C55E]" />
                    </div>
                    <div className="space-y-4">
                      {trustedSources.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-10 text-center">
                          <p className={`text-sm ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>{'No supporting snippets retrieved.'}</p>
                        </div>
                      ) : visibleTrustedSources.map((article, index) => (
                        <motion.div
                          key={article.id}
                          initial={{ opacity: 0, x: -16 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: index * 0.08 }}
                          className="rounded-2xl border border-[#22C55E]/15 bg-gradient-to-br from-[#22C55E]/12 to-[#22C55E]/5 p-5"
                        >
                          <div className="flex items-start justify-between gap-4 mb-3">
                            <div>
                              <div className="flex items-center gap-3 mb-2">
                                <span className="text-2xl">{article.logo}</span>
                                <div>
                                  <p className={isDarkMode ? 'text-white' : 'text-[#0F172A]'}>{article.source}</p>
                                  <p className={`text-sm ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>{article.date}</p>
                                </div>
                              </div>
                              <p className={`text-sm leading-relaxed ${isDarkMode ? 'text-[#CBD5E1]' : 'text-[#475569]'}`}>{article.title}</p>
                            </div>
                            <div className="text-right">
                              <p className="text-2xl text-[#22C55E]">{Math.round(article.similarity * 100)}%</p>
                              <p className="text-xs uppercase tracking-[0.16em] text-[#86EFAC]">{t('verifySimilarity')}</p>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <span className="rounded-full border border-[#22C55E]/20 bg-[#22C55E]/10 px-3 py-1 text-xs text-[#4ADE80]">Lexical overlap {Math.round(article.similarity * 100)}%</span>
                            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-[#94A3B8]">{t('verifyPublishedLabel', { date: article.date })}</span>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                    {trustedSources.length > 3 && (
                      <div className="mt-4 flex justify-center">
                        <button
                          type="button"
                          onClick={() => setShowAllTrustedSources((previous) => !previous)}
                          className={`inline-flex items-center rounded-full border px-3 py-1.5 text-xs transition-colors ${
                            isDarkMode
                              ? 'border-[#22C55E]/35 bg-[#22C55E]/10 text-[#86EFAC] hover:bg-[#22C55E]/16'
                              : 'border-[#22C55E]/30 bg-[#DCFCE7] text-[#15803D] hover:bg-[#BBF7D0]'
                          }`}
                        >
                          {showAllTrustedSources ? 'Show less' : `View all (${trustedSources.length})`}
                        </button>
                      </div>
                    )}
                  </div>

                  <div className={`rounded-2xl border p-6 ${isDarkMode ? 'bg-[#0B1120]/80 border-[#EF4444]/20' : 'bg-[#F8FAFC] border-[#FECACA]'}`}>
                    <div className="flex items-center justify-between mb-5">
                      <div>
                        <p className="text-sm text-[#EF4444]">{'Contradicting evidence snippets'}</p>
                        <p className={isDarkMode ? 'text-white' : 'text-[#0F172A]'}>{suspiciousSources.length} contradicting snippets</p>
                      </div>
                      <ShieldAlert className="w-5 h-5 text-[#EF4444]" />
                    </div>
                    <div className="space-y-4">
                      {suspiciousSources.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-10 text-center">
                          <p className={`text-sm ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>{'No contradicting snippets retrieved. This is not proof of truth.'}</p>
                        </div>
                      ) : visibleSuspiciousSources.map((article, index) => (
                        <motion.div
                          key={article.id}
                          initial={{ opacity: 0, x: 16 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: index * 0.08 }}
                          className={`rounded-2xl border p-5 ${
                            article.similarity >= 0.5
                              ? 'border-[#FBBF24]/20 bg-gradient-to-br from-[#FBBF24]/10 to-[#FBBF24]/5'
                              : 'border-[#EF4444]/20 bg-gradient-to-br from-[#EF4444]/12 to-[#EF4444]/5'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-4 mb-3">
                            <div>
                              <div className="flex items-center gap-3 mb-2">
                                <span className="text-2xl">{article.logo}</span>
                                <div>
                                  <p className={isDarkMode ? 'text-white' : 'text-[#0F172A]'}>{article.source}</p>
                                  <p className={`text-sm ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>{article.date}</p>
                                </div>
                              </div>
                              <p className={`text-sm leading-relaxed ${isDarkMode ? 'text-[#CBD5E1]' : 'text-[#475569]'}`}>{article.title}</p>
                            </div>
                            <div className="text-right">
                              <p className={article.similarity >= 0.5 ? 'text-2xl text-[#FBBF24]' : 'text-2xl text-[#EF4444]'}>{Math.round(article.similarity * 100)}%</p>
                              <p className={`text-xs uppercase tracking-[0.16em] ${article.similarity >= 0.5 ? 'text-[#FCD34D]' : 'text-[#FCA5A5]'}`}>{t('verifySimilarity')}</p>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <span className={`rounded-full border px-3 py-1 text-xs ${article.similarity >= 0.5 ? 'border-[#FBBF24]/20 bg-[#FBBF24]/10 text-[#FCD34D]' : 'border-[#EF4444]/20 bg-[#EF4444]/10 text-[#FCA5A5]'}`}>
                              Lexical overlap {Math.round(article.similarity * 100)}%
                            </span>
                            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-[#94A3B8]">{t('verifyPublishedLabel', { date: article.date })}</span>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                    {suspiciousSources.length > 3 && (
                      <div className="mt-4 flex justify-center">
                        <button
                          type="button"
                          onClick={() => setShowAllSuspiciousSources((previous) => !previous)}
                          className={`inline-flex items-center rounded-full border px-3 py-1.5 text-xs transition-colors ${
                            isDarkMode
                              ? 'border-[#EF4444]/35 bg-[#EF4444]/10 text-[#FCA5A5] hover:bg-[#EF4444]/16'
                              : 'border-[#EF4444]/30 bg-[#FEE2E2] text-[#B91C1C] hover:bg-[#FECACA]'
                          }`}
                        >
                          {showAllSuspiciousSources ? 'Show less' : `View all (${suspiciousSources.length})`}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Similarity Visualization */}
              <div className={`rounded-2xl border p-8 shadow-sm transition-colors ${
                isDarkMode ? 'bg-[#1E293B] border-[#334155]' : 'bg-white border-[#E2E8F0]'
              }`}>
                <div className="flex flex-col gap-4 mb-8 lg:flex-row lg:items-end lg:justify-between">
                  <div>
                    <h2 className={`text-xl mb-2 ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>{t('verifySourceSimilarityComparison')}</h2>
                    <p className={isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}>
                      {t('verifySimilarityHint')}
                    </p>
                  </div>

                  <div className="flex items-stretch gap-3 lg:flex-nowrap lg:justify-end">
                    <div 
                      className="min-w-[170px] rounded-xl px-4 py-3 border bg-gradient-to-br from-[#3B82F6]/12 to-[#3B82F6]/5 border-[#3B82F6]/20 transition-all duration-300 cursor-pointer hover:border-[#3B82F6]/60"
                      style={{ borderColor: '#3B82F6' + '33' }}
                      onMouseEnter={(e) => {
                        const target = e.currentTarget as HTMLDivElement;
                        target.style.borderColor = '#3B82F6';
                      }}
                      onMouseLeave={(e) => {
                        const target = e.currentTarget as HTMLDivElement;
                        target.style.borderColor = '#3B82F6' + '33';
                      }}
                    >
                      <p className={`text-xs uppercase tracking-[0.18em] ${isDarkMode ? 'text-[#93C5FD]' : 'text-[#1D4ED8]'}`}>{t('verifySourcesCompared')}</p>
                      <p className={`text-lg ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>{articles.length}</p>
                    </div>
                    <div 
                      className={`min-w-[170px] rounded-xl px-4 py-3 border transition-all duration-300 cursor-pointer ${getAverageMatchMeta(averageSimilarity).container}`}
                      onMouseEnter={(e) => {
                        const target = e.currentTarget as HTMLDivElement;
                        const meta = getAverageMatchMeta(averageSimilarity);
                        // Extract accent color from container class
                        if (averageSimilarity >= 70) {
                          target.style.borderColor = '#22C55E';
                        } else if (averageSimilarity >= 40) {
                          target.style.borderColor = '#F59E0B';
                        } else {
                          target.style.borderColor = '#EF4444';
                        }
                      }}
                      onMouseLeave={(e) => {
                        const target = e.currentTarget as HTMLDivElement;
                        if (averageSimilarity >= 70) {
                          target.style.borderColor = '#22C55E' + '33';
                        } else if (averageSimilarity >= 40) {
                          target.style.borderColor = '#F59E0B' + '33';
                        } else {
                          target.style.borderColor = '#EF4444' + '33';
                        }
                      }}
                    >
                      <p className={`text-xs uppercase tracking-[0.18em] ${getAverageMatchMeta(averageSimilarity).title}`}>{t('verifyAverageMatch')}</p>
                      <p className={`text-lg ${getAverageMatchMeta(averageSimilarity).value}`}>{averageSimilarity}%</p>
                      <p className={`text-xs mt-1 ${getAverageMatchMeta(averageSimilarity).title}`}>{getAverageMatchMeta(averageSimilarity).label}</p>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  {articles.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center">
                      <p className={`text-sm ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>{t('verifyNoArticlesToCompare')}</p>
                    </div>
                  ) : articles.map((article, index) => (
                    <motion.div
                      key={article.id}
                      initial={{ opacity: 0, y: 18 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: index * 0.08, duration: 0.35 }}
                      className={`rounded-2xl border p-5 transition-all duration-300 hover:-translate-y-0.5 ${
                        isDarkMode
                          ? 'bg-[#0F172A] border-[#334155] hover:border-[#3B82F6]/30 hover:shadow-lg hover:shadow-[#3B82F6]/10'
                          : 'bg-[#F8FAFC] border-[#E2E8F0] hover:border-[#CBD5E1] hover:shadow-md'
                      }`}
                    >
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:gap-6">
                        <div className="flex items-center gap-4 lg:min-w-[290px]">
                          <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-sm ${
                            isDarkMode ? 'bg-[#1E293B] text-white' : 'bg-white text-[#0F172A]'
                          }`}>
                            #{index + 1}
                          </div>
                          <div>
                            <div className="flex items-center gap-3 mb-1">
                              <p className={isDarkMode ? 'text-white' : 'text-[#0F172A]'}>{article.source}</p>
                              <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs ${getSimilarityMeta(article.similarity).background} ${getSimilarityMeta(article.similarity).text}`}>
                                {getSimilarityMeta(article.similarity).label}
                              </span>
                            </div>
                            <p className={`text-sm ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>{article.date}</p>
                          </div>
                        </div>

                        <div className="flex-1">
                          <div className="flex items-center justify-between mb-2">
                            <span className={`text-sm ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>{t('verifySimilarityScore')}</span>
                            <span className={`text-sm ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>{article.similarity.toFixed(2)}</span>
                          </div>
                          <div className={`relative h-4 rounded-full overflow-hidden ${isDarkMode ? 'bg-[#111827]' : 'bg-white'}`}>
                            <div className="absolute inset-0 opacity-60 bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.08),transparent)]"></div>
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${article.similarity * 100}%` }}
                              transition={{ delay: index * 0.08 + 0.15, duration: 0.7 }}
                              className="h-full rounded-full"
                              style={{
                                background: `linear-gradient(90deg, ${getSimilarityMeta(article.similarity).color}, ${getSimilarityMeta(article.similarity).color}CC)`
                              }}
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between lg:block lg:min-w-[90px] lg:text-right">
                          <p className={`text-2xl ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>
                            {(article.similarity * 100).toFixed(0)}%
                          </p>
                          <p className={`text-xs uppercase tracking-[0.14em] ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>
                            {t('verifyMatch')}
                          </p>
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>

              {/* News Timeline */}
              <div className={`rounded-2xl border p-8 shadow-sm transition-colors ${
                isDarkMode ? 'bg-[#1E293B] border-[#334155]' : 'bg-white border-[#E2E8F0]'
              }`}>
                <div className="flex flex-col gap-3 mb-8 lg:flex-row lg:items-end lg:justify-between">
                  <div>
                    <p className={`text-xs uppercase tracking-[0.18em] mb-2 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>{t('verifySpreadPattern')}</p>
                    <h2 className={`text-xl ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>{t('verifyNewsTimelineVisualization')}</h2>
                  </div>
                  <p className={isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}>{t('verifyTimelineHint')}</p>
                </div>

                <div className="relative">
                  {timeline.length === 0 ? (
                    <div className={`rounded-2xl border p-6 text-center ${isDarkMode ? 'bg-[#0F172A] border-white/8 text-[#94A3B8]' : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#64748B]'}`}>
                      {t('verifyNoArticlesToCompare')}
                    </div>
                  ) : (
                    <>
                      <div className="absolute left-8 right-8 top-9 hidden h-px bg-gradient-to-r from-[#3B82F6] via-[#22D3EE] to-[#22C55E] lg:block"></div>
                      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
                        {timeline.map((event, index) => (
                          <motion.div
                            key={`${event.source}-${index}`}
                            initial={{ opacity: 0, y: 18 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: index * 0.1 }}
                            className={`relative rounded-2xl border p-5 ${isDarkMode ? 'bg-[#0F172A] border-white/8' : 'bg-[#F8FAFC] border-[#E2E8F0]'}`}
                          >
                            <div className="flex items-center gap-3 mb-4">
                              <div className="relative z-10 flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-[#3B82F6] to-[#22D3EE] text-white shadow-lg shadow-[#22D3EE]/20">
                                {index + 1}
                              </div>
                              <div>
                                <p className={isDarkMode ? 'text-white' : 'text-[#0F172A]'}>{event.source}</p>
                                <p className={`text-sm ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>{event.date}</p>
                              </div>
                            </div>
                            <p className={`leading-relaxed ${isDarkMode ? 'text-[#CBD5E1]' : 'text-[#475569]'}`}>{event.event}</p>
                          </motion.div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Cross-Platform Verification */}
              <div className={`rounded-2xl border p-8 shadow-sm transition-colors ${
                isDarkMode ? 'bg-[#1E293B] border-[#334155]' : 'bg-white border-[#E2E8F0]'
              }`}>
                <h2 className={`text-xl mb-6 ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>{t('verifyCrossPlatformVerification')}</h2>
                
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                  <motion.button
                    type="button"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.05 }}
                    onClick={() => void handleOpenPlatform('reddit')}
                    className={`bg-gradient-to-br from-[#FF6A33]/10 to-[#FF4500]/5 border rounded-xl p-6 text-left cursor-pointer transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#FF4500]/10 ${
                      activePlatform === 'reddit' ? 'border-[#FF4500]/50 shadow-[0_0_0_1px_rgba(255,69,0,0.24)]' : 'border-[#FF4500]/20'
                    }`}
                  >
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-10 h-10 bg-[#FF4500] rounded-xl flex items-center justify-center">
                        <span className="text-white text-sm font-semibold leading-none">r/</span>
                      </div>
                      <div>
                        <p className={`text-sm ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>{t('verifyPlatformReddit')}</p>
                        <p className={`text-lg ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>
                          {isLoadingReddit ? t('verifyLoading') : (redditData ? t('verifyNodesCount', { count: redditSpreadNodes }) : 'Not analyzed')}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className={`w-2 h-2 rounded-full ${redditError ? 'bg-[#EF4444]' : isLoadingReddit ? 'bg-[#FBBF24]' : 'bg-[#22C55E]'}`}></div>
                      <p className={`text-sm ${redditError ? 'text-[#EF4444]' : isLoadingReddit ? 'text-[#FBBF24]' : 'text-[#22C55E]'}`}>
                        {redditError ? t('verifyLoadFailed') : isLoadingReddit ? t('verifyScanningReddit') : (redditData ? 'Sample loaded' : 'Ready to request')}
                      </p>
                    </div>
                  </motion.button>

                  {(["X", "Facebook", "Instagram"] as const).map((platform) => (
                    <div key={platform} className={`rounded-xl border p-6 ${isDarkMode ? 'border-white/10 bg-white/5' : 'border-slate-200 bg-slate-50'}`}>
                      <p className={isDarkMode ? 'text-white' : 'text-slate-900'}>{platform}</p>
                      <p className="mt-2 text-sm text-[#94A3B8]">Not connected</p>
                    </div>
                  ))}
                  <button type="button" onClick={() => void handleOpenPlatform('news')} className={`rounded-xl border p-6 text-left ${isDarkMode ? 'border-white/10 bg-white/5 text-white' : 'border-slate-200 bg-slate-50 text-slate-900'}`}>
                    <Newspaper className="mb-2 w-5 h-5 text-[#F97316]" /> News sources
                    <p className="mt-2 text-sm text-[#94A3B8]">{articles.length} retrieved snippets</p>
                  </button>
                </div>

                {activePlatform === 'reddit' && (
                  <div className={`mt-6 rounded-[28px] border p-8 relative overflow-hidden ${
                    isDarkMode
                      ? 'bg-[linear-gradient(180deg,rgba(8,15,31,0.94),rgba(15,23,42,0.9))] border-white/8 shadow-[0_18px_45px_rgba(2,6,23,0.35)]'
                      : 'bg-[#F8FAFC] border-[#E2E8F0]'
                  }`}>
                    <div className="absolute right-0 top-0 h-40 w-40 rounded-full bg-[#FF4500]/10 blur-3xl" />
                    <div className="relative space-y-5">
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                        <div>
                          <p className={`text-xs uppercase tracking-[0.18em] mb-2 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>{t('verifyRedditPropagation')}</p>
                          <h3 className={`text-xl ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>{t('verifyNarrativeSpreadNetwork')}</h3>
                        </div>
                        <div className="inline-flex items-center rounded-full border border-[#FF4500]/20 bg-[#FF4500]/10 px-3 py-1 text-xs text-[#FF8A5B]">
                          {t('verifyQueryPrefix')} {claim.length > 48 ? `${claim.slice(0, 48)}...` : claim}
                        </div>
                      </div>

                      {redditError && (
                        <div className="rounded-2xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-3 text-sm text-[#FCA5A5]">
                          {redditError}
                        </div>
                      )}

                      <div className={`rounded-[28px] border overflow-hidden ${
                        isDarkMode ? 'bg-[#111827] border-white/8' : 'bg-white border-[#E2E8F0]'
                      }`}>
                        {/* Network Graph Header */}
                        <div className="flex items-center justify-between gap-4 p-8 pb-6 border-b border-white/10">
                          <div>
                            <p className={`text-xs uppercase tracking-[0.24em] mb-2 ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>{t('verifyNarrativeSpreadNodes')}</p>
                            <p className={`text-3xl leading-none ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>
                              {isLoadingReddit ? '...' : redditSpreadNodes}
                            </p>
                          </div>
                          <div className="flex h-16 w-16 items-center justify-center rounded-[20px] bg-[#FF4500]/10">
                            <ShieldAlert className="w-8 h-8 text-[#FF8A5B]" />
                          </div>
                        </div>

                        {/* Network Graph Visualization */}
                        <div className="h-[350px] relative overflow-hidden p-6">
                          {/* Background grid effect */}
                          <div className="absolute inset-0 opacity-5">
                            <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                              <defs>
                                <pattern id="grid-reddit" width="10" height="10" patternUnits="userSpaceOnUse">
                                  <path d="M 10 0 L 0 0 0 10" fill="none" stroke="currentColor" strokeWidth="0.5" />
                                </pattern>
                              </defs>
                              <rect width="100" height="100" fill="url(#grid-reddit)" />
                            </svg>
                          </div>

                          {/* Network nodes visualization */}
                          <div className="relative w-full h-full">
                            {isLoadingReddit ? (
                              <div className="absolute inset-0 flex items-center justify-center">
                                <div className={`rounded-2xl border px-4 py-3 text-sm ${isDarkMode ? 'border-white/8 bg-white/5 text-[#94A3B8]' : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]'}`}>
                                  Loading propagation graph...
                                </div>
                              </div>
                            ) : redditGraphNodes.length === 0 ? (
                              <div className="absolute inset-0 flex items-center justify-center">
                                <div className={`rounded-2xl border px-4 py-3 text-sm ${isDarkMode ? 'border-white/8 bg-white/5 text-[#94A3B8]' : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]'}`}>
                                  Graph data unavailable.
                                </div>
                              </div>
                            ) : (
                              <>
                                <svg className="absolute inset-0 w-full h-full" style={{ pointerEvents: 'none' }}>
                                  {redditEdges.map((edge, idx) => {
                                    const sourceNode = redditGraphNodeMap.get(edge.source);
                                    const targetNode = redditGraphNodeMap.get(edge.target);
                                    if (!sourceNode || !targetNode) return null;
                                    return (
                                      <line
                                        key={`${edge.source}-${edge.target}-${idx}`}
                                        x1={`${sourceNode.x}%`}
                                        y1={`${sourceNode.y}%`}
                                        x2={`${targetNode.x}%`}
                                        y2={`${targetNode.y}%`}
                                        stroke="rgba(255, 138, 91, 0.32)"
                                        strokeWidth={Math.max(1, Math.min(edge.weight || 1, 4))}
                                      />
                                    );
                                  })}
                                </svg>

                                {redditGraphNodes.map((node, idx) => (
                                  <motion.div
                                    key={node.id}
                                    initial={{ scale: 0, opacity: 0 }}
                                    animate={{ scale: 1, opacity: 1 }}
                                    transition={{ delay: 0.1 + idx * 0.04 }}
                                    className="absolute z-10 -translate-x-1/2 -translate-y-1/2"
                                    style={{ left: `${node.x}%`, top: `${node.y}%` }}
                                    title={node.label}
                                  >
                                    <div
                                      className="rounded-full border flex items-center justify-center shadow-lg"
                                      style={{
                                        width: `${node.size}px`,
                                        height: `${node.size}px`,
                                        background: node.isPatientZero ? '#FF4500' : node.isTopAmplifier ? '#FBBF24' : 'rgba(255, 138, 91, 0.32)',
                                        borderColor: node.isPatientZero ? 'rgba(255,255,255,0.32)' : node.isTopAmplifier ? 'rgba(251,191,36,0.45)' : 'rgba(255,179,102,0.4)',
                                        boxShadow: node.isPatientZero ? '0 0 24px rgba(255,69,0,0.45)' : node.isTopAmplifier ? '0 0 20px rgba(251,191,36,0.35)' : '0 0 16px rgba(255,138,91,0.18)'
                                      }}
                                    >
                                      <div className="h-2.5 w-2.5 rounded-full bg-white/40" />
                                    </div>
                                  </motion.div>
                                ))}
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className={`rounded-2xl border p-5 cursor-pointer transition-all duration-300 hover:-translate-y-0.5 ${
                          isDarkMode
                            ? 'bg-white/5 border-white/8 hover:border-[#38BDF8]/40 hover:shadow-[0_12px_26px_rgba(56,189,248,0.18)]'
                            : 'bg-white border-[#E2E8F0] hover:border-[#7DD3FC] hover:shadow-md'
                        }`}>
                          <p className={`text-xs uppercase tracking-[0.18em] mb-2 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>{t('verifyEventsCaptured')}</p>
                          <p className={`text-2xl ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>{redditEventsCapturedLabel}</p>
                        </div>
                        <div className={`rounded-2xl border p-5 cursor-pointer transition-all duration-300 hover:-translate-y-0.5 ${
                          isDarkMode
                            ? 'bg-white/5 border-white/8 hover:border-[#FB923C]/45 hover:shadow-[0_12px_26px_rgba(251,146,60,0.2)]'
                            : 'bg-white border-[#E2E8F0] hover:border-[#FDBA74] hover:shadow-md'
                        }`}>
                          <p className={`text-xs uppercase tracking-[0.18em] mb-2 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>Earliest observed account</p>
                          <p className={`text-sm leading-relaxed font-semibold ${isDarkMode ? 'text-[#FB923C]' : 'text-[#C2410C]'}`}>{redditPatientZeroLabel}</p>
                        </div>
                        <div className={`rounded-2xl border p-5 cursor-pointer transition-all duration-300 hover:-translate-y-0.5 ${
                          isDarkMode
                            ? 'bg-white/5 border-white/8 hover:border-[#A78BFA]/40 hover:shadow-[0_12px_26px_rgba(167,139,250,0.2)]'
                            : 'bg-white border-[#E2E8F0] hover:border-[#C4B5FD] hover:shadow-md'
                        }`}>
                          <p className={`text-xs uppercase tracking-[0.18em] mb-2 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>Most observed reply links</p>
                          <p className={`text-sm leading-relaxed ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>{redditTopAmplifierLabel}</p>
                        </div>
                      </div>

                      <ClaimDnaPanel dna={redditData?.claim_dna ?? redditData?.analysis.claim_dna} isDarkMode={isDarkMode} />
                      {redditData?.narrative_evolution && <NarrativeEvolutionPanel report={redditData.narrative_evolution} isDarkMode={isDarkMode}/>}
                      <p className="text-xs text-slate-400">Only recorded replies are linked. Earliest observed is limited to the sample, not the true origin. Reply relationships do not establish endorsement.</p>
                      <SpreadTimelinePanel
                        isDarkMode={isDarkMode}
                        eyebrow={platformSpreadTimelines.reddit.eyebrow}
                        heading={platformSpreadTimelines.reddit.heading}
                        events={platformSpreadTimelines.reddit.events}
                      />

                      <div className={`rounded-[28px] border overflow-hidden ${
                        isDarkMode ? 'bg-[#111827] border-white/8' : 'bg-white border-[#E2E8F0]'
                      }`}>
                        <div className="flex items-center justify-between gap-4 p-8 pb-6 border-b border-white/10">
                          <div>
                            <p className={`text-xs uppercase tracking-[0.24em] mb-2 ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>Threat Intelligence</p>
                            <h4 className={`text-lg ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>Anomaly Detection</h4>
                          </div>
                          <div className="inline-flex items-center rounded-full border border-[#F59E0B]/20 bg-[#F59E0B]/10 px-3 py-1 text-xs text-[#FCD34D]">
                            {isLoadingRedditInsights ? 'Inspecting propagation patterns...' : redditAnomalyData ? `${redditAnomalies.length} anomalies detected` : 'Not assessed'}
                          </div>
                        </div>

                        <div className="p-8 space-y-5">
                          {isLoadingRedditInsights ? (
                            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                              {[1, 2, 3].map((index) => (
                                <div
                                  key={index}
                                  className={`rounded-2xl border p-5 animate-pulse ${
                                    isDarkMode ? 'bg-white/5 border-white/8' : 'bg-[#F8FAFC] border-[#E2E8F0]'
                                  }`}
                                >
                                  <div className={`h-3 w-28 rounded-full mb-4 ${isDarkMode ? 'bg-white/10' : 'bg-slate-200'}`} />
                                  <div className={`h-7 w-20 rounded-full mb-4 ${isDarkMode ? 'bg-white/10' : 'bg-slate-200'}`} />
                                  <div className={`h-3 w-full rounded-full mb-2 ${isDarkMode ? 'bg-white/10' : 'bg-slate-200'}`} />
                                  <div className={`h-3 w-4/5 rounded-full ${isDarkMode ? 'bg-white/10' : 'bg-slate-200'}`} />
                                </div>
                              ))}
                            </div>
                          ) : redditAnomalies.length === 0 ? (
                            <div className={`rounded-2xl border p-6 ${isDarkMode ? 'bg-white/5 border-white/8' : 'bg-[#F8FAFC] border-[#E2E8F0]'}`}>
                              <p className={isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}>
                                {redditAnomalyData ? 'No anomaly patterns were flagged in this sample.' : 'Anomaly analysis unavailable or insufficient observations.'}
                              </p>
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                              {redditAnomalies.map((anomaly) => {
                                const severityStyles = getSeverityStyles(anomaly.severity);
                                return (
                                  <div
                                    key={`${anomaly.type}-${anomaly.score}`}
                                    className={`rounded-2xl border p-5 ${
                                      isDarkMode
                                        ? `bg-[linear-gradient(180deg,rgba(15,23,42,0.92),rgba(15,23,42,0.72))] ${severityStyles.border}`
                                        : `bg-white ${severityStyles.border}`
                                    }`}
                                  >
                                    <div className="flex items-start justify-between gap-4 mb-5">
                                      <div>
                                        <p className={`text-xs uppercase tracking-[0.18em] mb-2 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>
                                          {getAnomalyTypeLabel(anomaly.type)}
                                        </p>
                                        <div className={`inline-flex items-center rounded-full border px-3 py-1 text-xs ${severityStyles.pill}`}>
                                          Severity: {anomaly.severity}
                                        </div>
                                      </div>
                                      <div className="text-right">
                                        <p className="text-3xl leading-none" style={{ color: severityStyles.score }}>{anomaly.score}</p>
                                        <p className={`text-xs uppercase tracking-[0.16em] mt-1 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>Score</p>
                                      </div>
                                    </div>

                                    <p className={`text-sm leading-relaxed mb-4 ${isDarkMode ? 'text-[#CBD5E1]' : 'text-[#475569]'}`}>
                                      {anomaly.explanation || 'Suspicious propagation behavior detected in the Reddit activity sample.'}
                                    </p>

                                    <div className="space-y-3">
                                      <div>
                                        <p className={`text-xs uppercase tracking-[0.16em] mb-2 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>Accounts Involved</p>
                                        <div className="flex flex-wrap gap-2">
                                          {anomaly.accounts.length > 0 ? anomaly.accounts.map((account) => (
                                            <span
                                              key={account}
                                              className={`inline-flex items-center rounded-full border px-3 py-1 text-xs ${
                                                isDarkMode ? 'border-white/10 bg-white/5 text-[#E2E8F0]' : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]'
                                              }`}
                                            >
                                              {account}
                                            </span>
                                          )) : (
                                            <span className={`text-sm ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>No accounts isolated</span>
                                          )}
                                        </div>
                                      </div>

                                      {(anomaly.domain || anomaly.narrative_key) && (
                                        <div className={`rounded-xl border px-4 py-3 ${isDarkMode ? 'border-white/8 bg-white/5' : 'border-[#E2E8F0] bg-[#F8FAFC]'}`}>
                                          <p className={`text-xs uppercase tracking-[0.16em] mb-1 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>Evidence</p>
                                          <p className={`text-sm ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>
                                            {anomaly.domain ? `Domain: ${anomaly.domain}` : `Claim: ${anomaly.narrative_key}`}
                                          </p>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className={`rounded-[28px] border overflow-hidden ${
                        isDarkMode ? 'bg-[#111827] border-white/8' : 'bg-white border-[#E2E8F0]'
                      }`}>
                        <div className="flex items-center justify-between gap-4 p-8 pb-6 border-b border-white/10">
                          <div>
                            <p className={`text-xs uppercase tracking-[0.24em] mb-2 ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>Automation Risk</p>
                            <h4 className={`text-lg ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>Bot Detection</h4>
                          </div>
                          <div className="inline-flex items-center rounded-full border border-[#3B82F6]/20 bg-[#3B82F6]/10 px-3 py-1 text-xs text-[#93C5FD]">
                            {isLoadingRedditInsights ? 'Scoring accounts...' : redditBotData ? `${suspiciousAccounts.length} accounts flagged` : 'Not assessed'}
                          </div>
                        </div>

                        <div className="p-8 space-y-6">
                          <div>
                            <div className="flex items-center justify-between gap-4 mb-4">
                              <div>
                                <p className={`text-xs uppercase tracking-[0.16em] mb-1 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>Suspicious Accounts</p>
                                <p className={isDarkMode ? 'text-white' : 'text-[#0F172A]'}>Heuristic signals for review — not proof of automation</p>
                              </div>
                            </div>

                            {isLoadingRedditInsights ? (
                              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                                {[1, 2].map((index) => (
                                  <div
                                    key={index}
                                    className={`rounded-2xl border p-5 animate-pulse ${
                                      isDarkMode ? 'bg-white/5 border-white/8' : 'bg-[#F8FAFC] border-[#E2E8F0]'
                                    }`}
                                  >
                                    <div className={`h-3 w-24 rounded-full mb-4 ${isDarkMode ? 'bg-white/10' : 'bg-slate-200'}`} />
                                    <div className={`h-8 w-20 rounded-full mb-4 ${isDarkMode ? 'bg-white/10' : 'bg-slate-200'}`} />
                                    <div className={`h-3 w-full rounded-full mb-2 ${isDarkMode ? 'bg-white/10' : 'bg-slate-200'}`} />
                                    <div className={`h-3 w-3/4 rounded-full ${isDarkMode ? 'bg-white/10' : 'bg-slate-200'}`} />
                                  </div>
                                ))}
                              </div>
                            ) : suspiciousAccounts.length === 0 ? (
                              <div className={`rounded-2xl border p-6 ${isDarkMode ? 'bg-white/5 border-white/8' : 'bg-[#F8FAFC] border-[#E2E8F0]'}`}>
                                <p className={isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}>
                                  {redditBotData ? 'No accounts flagged in this sample; this does not establish that accounts are human.' : 'Account analysis unavailable or insufficient observations.'}
                                </p>
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                                {suspiciousAccounts.map((account) => {
                                  const riskStyles = getRiskStyles(account.risk_level);
                                  return (
                                    <div
                                      key={account.user_id}
                                      className={`rounded-2xl border p-5 ${
                                        isDarkMode
                                          ? `bg-[linear-gradient(180deg,rgba(15,23,42,0.92),rgba(15,23,42,0.72))] ${riskStyles.border}`
                                          : `bg-white ${riskStyles.border}`
                                      }`}
                                    >
                                      <div className="flex items-start justify-between gap-4 mb-5">
                                        <div>
                                          <p className={`text-xs uppercase tracking-[0.16em] mb-2 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>User</p>
                                          <p className={isDarkMode ? 'text-white' : 'text-[#0F172A]'}>{account.user_id}</p>
                                        </div>
                                        <div className="text-right">
                                          <p className="text-3xl leading-none" style={{ color: riskStyles.score }}>{account.bot_risk_score}</p>
                                          <p className={`text-xs uppercase tracking-[0.16em] mt-1 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>Bot Risk</p>
                                        </div>
                                      </div>

                                      <div className={`inline-flex items-center rounded-full border px-3 py-1 text-xs mb-4 ${riskStyles.pill}`}>
                                        Risk Level: {account.risk_level}
                                      </div>

                                      <div>
                                        <p className={`text-xs uppercase tracking-[0.16em] mb-2 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>Signals</p>
                                        <div className="flex flex-wrap gap-2">
                                          {account.signals.map((signal) => (
                                            <span
                                              key={`${account.user_id}-${signal}`}
                                              className={`inline-flex items-center rounded-full border px-3 py-1 text-xs ${
                                                isDarkMode ? 'border-white/10 bg-white/5 text-[#E2E8F0]' : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]'
                                              }`}
                                            >
                                              {signal}
                                            </span>
                                          ))}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          <div>
                            <div className="flex items-center justify-between gap-4 mb-4">
                              <div>
                                <p className={`text-xs uppercase tracking-[0.16em] mb-1 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>Coordinated Clusters</p>
                                <p className={isDarkMode ? 'text-white' : 'text-[#0F172A]'}>Groups of accounts that appear to coordinate around the same narrative</p>
                              </div>
                            </div>

                            {coordinatedClusters.length === 0 ? (
                              <div className={`rounded-2xl border p-6 ${isDarkMode ? 'bg-white/5 border-white/8' : 'bg-[#F8FAFC] border-[#E2E8F0]'}`}>
                                <p className={isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}>
                                  No coordinated clusters were isolated from the current Reddit sample.
                                </p>
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                                {coordinatedClusters.map((cluster) => {
                                  const clusterRiskLevel = cluster.cluster_risk_score >= 70 ? 'high' : cluster.cluster_risk_score >= 40 ? 'moderate' : 'low';
                                  const riskStyles = getRiskStyles(clusterRiskLevel);
                                  return (
                                    <div
                                      key={cluster.cluster_id}
                                      className={`rounded-2xl border p-5 ${
                                        isDarkMode
                                          ? `bg-[linear-gradient(180deg,rgba(15,23,42,0.92),rgba(15,23,42,0.72))] ${riskStyles.border}`
                                          : `bg-white ${riskStyles.border}`
                                      }`}
                                    >
                                      <div className="flex items-start justify-between gap-4 mb-4">
                                        <div>
                                          <p className={`text-xs uppercase tracking-[0.16em] mb-2 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>{cluster.cluster_id.replace('_', ' ').toUpperCase()}</p>
                                          <p className={isDarkMode ? 'text-white' : 'text-[#0F172A]'}>{cluster.shared_claim}</p>
                                        </div>
                                        <div className="text-right">
                                          <p className="text-3xl leading-none" style={{ color: riskStyles.score }}>{cluster.cluster_risk_score}</p>
                                          <p className={`text-xs uppercase tracking-[0.16em] mt-1 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>Cluster Risk</p>
                                        </div>
                                      </div>

                                      <p className={`text-xs uppercase tracking-[0.16em] mb-2 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>Members</p>
                                      <div className="flex flex-wrap gap-2">
                                        {cluster.members.map((member) => (
                                          <span
                                            key={`${cluster.cluster_id}-${member}`}
                                            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs ${
                                              isDarkMode ? 'border-white/10 bg-white/5 text-[#E2E8F0]' : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]'
                                            }`}
                                          >
                                            {member}
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activePlatform === 'news' && (
                  <div className="mt-6 space-y-3">
                    <h3>Retrieved news evidence (not propagation data)</h3>
                    {articles.length ? articles.map(article => (
                      <div key={article.id} className="rounded-xl border border-slate-500/20 p-4">
                        <a href={article.url} target="_blank" rel="noreferrer" className="text-blue-400">{article.title}</a>
                        <p className="text-sm text-slate-400">{article.source} · {article.date} · {article.stance || 'stance unavailable'}</p>
                      </div>
                    )) : <p>No news evidence retrieved.</p>}
                  </div>
                )}
                <div className={`mt-6 p-4 rounded-xl ${isDarkMode ? 'bg-[#0F172A]' : 'bg-[#F8FAFC]'}`}>
                  <p className={`text-sm ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>
                    <strong className={isDarkMode ? 'text-white' : 'text-[#0F172A]'}>{t('verifyCrossPlatformSummaryLabel')}</strong> Reddit observations and retrieved news snippets are available. Other platforms require authorized integrations.
                  </p>
                </div>
              </div>

              {/* Image Verification (if image uploaded) */}
              {uploadedImage && (
                <div className={`rounded-2xl border p-8 shadow-sm transition-colors ${
                  isDarkMode ? 'bg-[#1E293B] border-[#334155]' : 'bg-white border-[#E2E8F0]'
                }`}>
                  <div className="flex items-center gap-2 mb-6">
                    <ImageIcon className="w-5 h-5 text-[#3B82F6]" />
                    <h2 className={`text-xl ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>{t('verifyImageClaimVerification')}</h2>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div>
                      <p className={`text-sm mb-3 ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>{t('verifyUploadedImage')}</p>
                      <img
                        src={uploadedImage}
                        alt={t('verifyUploadedAlt')}
                        className={`w-full rounded-xl border ${isDarkMode ? 'border-[#334155]' : 'border-[#E2E8F0]'}`}
                      />
                    </div>

                    <div>
                      <p className={`text-sm mb-3 ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>{t('verifyExtractedText')}</p>
                      <div className={`rounded-xl p-4 mb-4 ${isDarkMode ? 'bg-[#0F172A]' : 'bg-[#F8FAFC]'}`}>
                        <p className={isDarkMode ? 'text-white' : 'text-[#0F172A]'}>{ocrText || claim}</p>
                      </div>
                      
                      <div className="bg-gradient-to-br from-[#22C55E]/10 to-[#22C55E]/5 border border-[#22C55E]/20 rounded-xl p-4">
                        <div className="flex items-start gap-3">
                          <CheckCircle2 className="w-5 h-5 text-[#22C55E] flex-shrink-0 mt-0.5" />
                          <div>
                            <p className="text-sm text-[#22C55E] mb-1">{t('verifyTextExtractedTitle')}</p>
                            <p className={`text-sm ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>
                              {t('verifyTextExtractedBody')}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {isAnalyzing && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className={`rounded-[28px] border p-8 shadow-sm transition-colors ${
                isDarkMode
                  ? 'bg-[radial-gradient(circle_at_top_right,rgba(34,211,238,0.12),transparent_28%),linear-gradient(180deg,rgba(15,23,42,0.96),rgba(30,41,59,0.92))] border-white/8 shadow-[0_28px_80px_rgba(2,6,23,0.5)]'
                  : 'bg-white border-[#E2E8F0]'
              }`}
            >
              <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <p className={`text-xs uppercase tracking-[0.18em] mb-2 ${isDarkMode ? 'text-[#64748B]' : 'text-[#94A3B8]'}`}>{t('verifyReloading')}</p>
                  <h2 className={`text-2xl mb-3 ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>{t('verifyAnalyzingUpdatedClaim')}</h2>
                  <p className={isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}>
                    {t('verifyReloadingDesc')}
                  </p>
                </div>

                <div className="flex items-center gap-3 rounded-2xl border border-[#22D3EE]/20 bg-[#22D3EE]/10 px-5 py-4">
                  <div className="h-10 w-10 rounded-full border-2 border-[#22D3EE]/30 border-t-[#22D3EE] animate-spin" />
                  <div>
                    <p className="text-sm text-[#22D3EE]">{t('verifyRefreshInProgress')}</p>
                    <p className={`text-xs ${isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>{t('verifyRefreshHint')}</p>
                  </div>
                </div>
              </div>

              <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-4">
                {[1, 2, 3].map((index) => (
                  <div
                    key={index}
                    className={`rounded-2xl border p-5 animate-pulse ${
                      isDarkMode ? 'bg-white/5 border-white/8' : 'bg-[#F8FAFC] border-[#E2E8F0]'
                    }`}
                  >
                    <div className={`h-3 w-28 rounded-full mb-4 ${isDarkMode ? 'bg-white/10' : 'bg-slate-200'}`} />
                    <div className={`h-8 w-20 rounded-full mb-4 ${isDarkMode ? 'bg-white/10' : 'bg-slate-200'}`} />
                    <div className={`h-3 w-full rounded-full mb-2 ${isDarkMode ? 'bg-white/10' : 'bg-slate-200'}`} />
                    <div className={`h-3 w-4/5 rounded-full ${isDarkMode ? 'bg-white/10' : 'bg-slate-200'}`} />
                  </div>
                ))}
              </div>
            </motion.div>
          )}

          {/* Empty State */}
          {!showResults && !isAnalyzing && (
            <div className={`rounded-2xl border-2 border-dashed p-16 text-center transition-colors ${
              isDarkMode ? 'bg-[#1E293B] border-[#475569]' : 'bg-white border-[#CBD5E1]'
            }`}>
              <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${
                isDarkMode ? 'bg-[#0F172A]' : 'bg-[#F8FAFC]'
              }`}>
                <Sparkles className="w-8 h-8 text-[#94A3B8]" />
              </div>
              <h3 className={`text-xl mb-2 ${isDarkMode ? 'text-white' : 'text-[#0F172A]'}`}>{t('verifyEmptyTitle')}</h3>
              <p className={isDarkMode ? 'text-[#94A3B8]' : 'text-[#64748B]'}>{t('verifyEmptyDesc')}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

