from dotenv import load_dotenv
import os
import sys
import logging

load_dotenv()

logger = logging.getLogger(__name__)


class Settings:
    """Application settings loaded from environment variables."""

    # ============ Database & Core ============
    SUPABASE_URL: str = os.getenv("SUPABASE_URL", "")
    SUPABASE_KEY: str = os.getenv("SUPABASE_KEY", "")
    SUPABASE_USE_DIRECT_DB: bool = os.getenv("SUPABASE_USE_DIRECT_DB", "false").lower() == "true"
    SUPABASE_DIRECT_DB_URL: str = os.getenv("SUPABASE_DIRECT_DB_URL", "")

    # ============ External APIs ============
    NEWSAPI_KEY: str = os.getenv("NEWSAPI_KEY", "")
    GOOGLE_FACT_CHECK_API_KEY: str = os.getenv("GOOGLE_FACT_CHECK_API_KEY", "")
    GOOGLE_FACT_CHECK_API_URL: str = os.getenv(
        "GOOGLE_FACT_CHECK_API_URL",
        "https://factchecktools.googleapis.com/v1alpha1/claims:search",
    )
    GOOGLE_AI_STUDIO_API_KEY: str = os.getenv("GOOGLE_AI_STUDIO_API_KEY", "")
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    VIRUSTOTAL_API_KEY: str = os.getenv("VIRUSTOTAL_API_KEY", "")
    OPENPHISH_FEED_URL: str = os.getenv("OPENPHISH_FEED_URL", "")
    REDDIT_USER_AGENT: str = os.getenv("REDDIT_USER_AGENT", "")
    TEST_DB_API_TOKEN: str = os.getenv("TEST_DB_API_TOKEN", "")

    # ============ Rate Limiting ============
    RATE_LIMIT_ENABLED: bool = os.getenv("RATE_LIMIT_ENABLED", "true").lower() == "true"
    RATE_LIMIT_WINDOW_SECONDS: int = int(os.getenv("RATE_LIMIT_WINDOW_SECONDS", "60"))
    RATE_LIMIT_VERIFY_PER_WINDOW: int = int(os.getenv("RATE_LIMIT_VERIFY_PER_WINDOW", "30"))
    RATE_LIMIT_ANALYSIS_PER_WINDOW: int = int(os.getenv("RATE_LIMIT_ANALYSIS_PER_WINDOW", "45"))
    RATE_LIMIT_DASHBOARD_PER_WINDOW: int = int(os.getenv("RATE_LIMIT_DASHBOARD_PER_WINDOW", "180"))
    RATE_LIMIT_HISTORY_PER_WINDOW: int = int(os.getenv("RATE_LIMIT_HISTORY_PER_WINDOW", "180"))
    RATE_LIMIT_TRENDING_PER_WINDOW: int = int(os.getenv("RATE_LIMIT_TRENDING_PER_WINDOW", "60"))
    RATE_LIMIT_TEST_DB_PER_WINDOW: int = int(os.getenv("RATE_LIMIT_TEST_DB_PER_WINDOW", "15"))

    # ============ Credibility Engine Weights & Thresholds ============
    CREDIBILITY_TOP_ARTICLES_CONSIDERED: int = int(os.getenv("CREDIBILITY_TOP_ARTICLES_CONSIDERED", "5"))
    CREDIBILITY_RELEVANCE_MIN: int = int(os.getenv("CREDIBILITY_RELEVANCE_MIN", "45"))
    CREDIBILITY_WEIGHT_MEAN_QUALITY: float = float(os.getenv("CREDIBILITY_WEIGHT_MEAN_QUALITY", "0.60"))
    CREDIBILITY_WEIGHT_TRUST_RATIO: float = float(os.getenv("CREDIBILITY_WEIGHT_TRUST_RATIO", "0.20"))
    CREDIBILITY_WEIGHT_SUPPORT_RATIO: float = float(os.getenv("CREDIBILITY_WEIGHT_SUPPORT_RATIO", "0.20"))
    CREDIBILITY_CONTRADICTION_PENALTY: float = float(os.getenv("CREDIBILITY_CONTRADICTION_PENALTY", "25"))
    CREDIBILITY_TRUE_THRESHOLD: int = int(os.getenv("CREDIBILITY_TRUE_THRESHOLD", "75"))
    CREDIBILITY_UNVERIFIED_THRESHOLD: int = int(os.getenv("CREDIBILITY_UNVERIFIED_THRESHOLD", "45"))

    # ============ NLP Language Support ============
    # Supported language list (must align with i18n config and backend localization)
    SUPPORTED_BACKEND_LANGUAGES: list[str] = [
        lang.strip()
        for lang in os.getenv(
            "SUPPORTED_BACKEND_LANGUAGES",
            "en,hi,mr",
        )
        .split(",")
        if lang.strip()
    ]
    DEFAULT_LANGUAGE: str = os.getenv("DEFAULT_LANGUAGE", "en")

    # ============ NLP Algorithm Tuning ============
    # Relevance scoring: weights for lexical recall, jaccard, and phrase overlap
    NLP_RELEVANCE_WEIGHT_RECALL: float = float(
        os.getenv("NLP_RELEVANCE_WEIGHT_RECALL", "0.65")
    )
    NLP_RELEVANCE_WEIGHT_JACCARD: float = float(
        os.getenv("NLP_RELEVANCE_WEIGHT_JACCARD", "0.25")
    )
    NLP_RELEVANCE_WEIGHT_PHRASE: float = float(
        os.getenv("NLP_RELEVANCE_WEIGHT_PHRASE", "0.10")
    )

    # Stance detection: confidence thresholds for support/contradiction assertions
    NLP_STANCE_SUPPORT_MIN_CONFIDENCE: float = float(
        os.getenv("NLP_STANCE_SUPPORT_MIN_CONFIDENCE", "0.75")
    )
    NLP_STANCE_CONTRADICTION_MIN_CONFIDENCE: float = float(
        os.getenv("NLP_STANCE_CONTRADICTION_MIN_CONFIDENCE", "0.85")
    )
    NLP_STANCE_RELATED_RELEVANCE_HIGH: int = int(
        os.getenv("NLP_STANCE_RELATED_RELEVANCE_HIGH", "60")
    )
    NLP_STANCE_RELATED_RELEVANCE_MED: int = int(
        os.getenv("NLP_STANCE_RELATED_RELEVANCE_MED", "35")
    )

    # Stance cue lexicons (comma-separated; configurable without code changes)
    NLP_STANCE_SUPPORT_CUES: list[str] = [
        cue.strip()
        for cue in os.getenv(
            "NLP_STANCE_SUPPORT_CUES",
            "confirmed,confirms,verified,verify,officially,announced,evidence shows,reports,shows,supports,backed",
        )
        .split(",")
        if cue.strip()
    ]
    NLP_STANCE_CONTRADICTION_CUES: list[str] = [
        cue.strip()
        for cue in os.getenv(
            "NLP_STANCE_CONTRADICTION_CUES",
            "false,hoax,debunked,debunks,debunk,misleading,not true,no evidence,denies,denied,deny,refuted,unfounded,rumor,contradicts,contradicted,contradicting",
        )
        .split(",")
        if cue.strip()
    ]

    # Embeddings model configuration (for hybrid relevance scoring)
    NLP_EMBEDDINGS_MODEL: str = os.getenv(
        "NLP_EMBEDDINGS_MODEL", "all-MiniLM-L6-v2"
    )
    NLP_EMBEDDINGS_BATCH_SIZE: int = int(
        os.getenv("NLP_EMBEDDINGS_BATCH_SIZE", "32")
    )

    # Feature flags for NLP improvements
    NLP_ENABLE_EMBEDDINGS_RERANK: bool = (
        os.getenv("NLP_ENABLE_EMBEDDINGS_RERANK", "false").lower() == "true"
    )
    NLP_ENABLE_ADVANCED_PREPROCESSING: bool = (
        os.getenv("NLP_ENABLE_ADVANCED_PREPROCESSING", "false").lower() == "true"
    )

    # ============ API Timeouts & Retry Behavior ============
    API_TIMEOUT_NEWS_SEARCH: int = int(os.getenv("API_TIMEOUT_NEWS_SEARCH", "15"))
    API_TIMEOUT_GEMINI: int = int(os.getenv("API_TIMEOUT_GEMINI", "20"))
    API_TIMEOUT_REDDIT: int = int(os.getenv("API_TIMEOUT_REDDIT", "10"))
    API_TIMEOUT_DOMAIN_SECURITY: int = int(os.getenv("API_TIMEOUT_DOMAIN_SECURITY", "25"))
    ROUTE_TIMEOUT_VERIFY_CLAIM: int = int(os.getenv("ROUTE_TIMEOUT_VERIFY_CLAIM", "30"))
    ROUTE_TIMEOUT_ANALYSIS: int = int(os.getenv("ROUTE_TIMEOUT_ANALYSIS", "30"))

    API_RETRY_MAX_ATTEMPTS: int = int(os.getenv("API_RETRY_MAX_ATTEMPTS", "2"))
    API_RETRY_BACKOFF_SECONDS: int = int(os.getenv("API_RETRY_BACKOFF_SECONDS", "1"))

    # ============ Caching ============
    CACHE_ENABLE_TRENDING_NEWS: bool = (
        os.getenv("CACHE_ENABLE_TRENDING_NEWS", "true").lower() == "true"
    )
    CACHE_TTL_TRENDING_SECONDS: int = int(os.getenv("CACHE_TTL_TRENDING_SECONDS", "1800"))
    CACHE_TTL_TRENDING_EMPTY_SECONDS: int = int(
        os.getenv("CACHE_TTL_TRENDING_EMPTY_SECONDS", "60")
    )
    CACHE_ENABLE_CLAIMS: bool = os.getenv("CACHE_ENABLE_CLAIMS", "true").lower() == "true"
    CACHE_TTL_CLAIMS_SECONDS: int = int(os.getenv("CACHE_TTL_CLAIMS_SECONDS", "3600"))

    # ============ Frontend CORS ============
    BACKEND_CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in os.getenv(
            "BACKEND_CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173",
        ).split(",")
        if origin.strip()
    ]


settings = Settings()


def validate_required_settings() -> None:
    """Validate required settings and log startup diagnostics for NLP setup."""
    missing: list[str] = []

    # Required: Database
    if not settings.SUPABASE_URL:
        missing.append("SUPABASE_URL")
    if not settings.SUPABASE_KEY:
        missing.append("SUPABASE_KEY")

    if missing:
        raise ValueError(f"Missing required environment variables: {', '.join(missing)}")

    logger.info("✓ Required settings validated (Supabase configured)")


def log_startup_diagnostics() -> None:
    """Log startup diagnostics for NLP setup and external provider availability."""
    logger.info("\n" + "=" * 70)
    logger.info("ORIGINX NLP STARTUP DIAGNOSTICS")
    logger.info("=" * 70)

    # Language support
    logger.info(f"\n[LANGUAGE SUPPORT]")
    logger.info(f"  Default language: {settings.DEFAULT_LANGUAGE}")
    logger.info(f"  Supported backend languages: {', '.join(settings.SUPPORTED_BACKEND_LANGUAGES)}")
    logger.info(f"  Trending news caching: {'enabled' if settings.CACHE_ENABLE_TRENDING_NEWS else 'disabled'}")
    logger.info(f"  Claim result caching: {'enabled' if settings.CACHE_ENABLE_CLAIMS else 'disabled'}")

    # NLP algorithms
    logger.info(f"\n[NLP ALGORITHM CONFIGURATION]")
    logger.info(f"  Embeddings reranking: {'ENABLED' if settings.NLP_ENABLE_EMBEDDINGS_RERANK else 'disabled (lexical fallback active)'}")
    logger.info(f"  Advanced preprocessing: {'ENABLED' if settings.NLP_ENABLE_ADVANCED_PREPROCESSING else 'disabled'}")
    logger.info(f"  Relevance weights: recall={settings.NLP_RELEVANCE_WEIGHT_RECALL}, jaccard={settings.NLP_RELEVANCE_WEIGHT_JACCARD}, phrase={settings.NLP_RELEVANCE_WEIGHT_PHRASE}")
    logger.info(f"  Credibility thresholds: True={settings.CREDIBILITY_TRUE_THRESHOLD}%, Unverified={settings.CREDIBILITY_UNVERIFIED_THRESHOLD}%")

    # External providers: REQUIRED
    logger.info(f"\n[EXTERNAL PROVIDERS - REQUIRED]")
    news_api_status = "✓ CONFIGURED" if settings.NEWSAPI_KEY else "✗ MISSING (trending news, search will fail)"
    logger.info(f"  NewsAPI: {news_api_status}")

    fact_check_status = "✓ CONFIGURED" if settings.GOOGLE_FACT_CHECK_API_KEY else "⊘ not configured (Google Fact Check will be skipped)"
    logger.info(f"  Google Fact Check API: {fact_check_status}")

    gemini_status = "✓ CONFIGURED" if settings.GOOGLE_AI_STUDIO_API_KEY else "✗ MISSING (summarization will use fallback templates)"
    logger.info(f"  Google Gemini API: {gemini_status}")
    if settings.GOOGLE_AI_STUDIO_API_KEY:
        logger.info(f"    Model: {settings.GEMINI_MODEL}")

    # External providers: OPTIONAL (with clear fallback info)
    logger.info(f"\n[EXTERNAL PROVIDERS - OPTIONAL (with fallbacks)]")

    if settings.VIRUSTOTAL_API_KEY:
        logger.info(f"  ✓ VirusTotal: CONFIGURED (domain reputation checks enabled)")
    else:
        logger.info(f"  ⊘ VirusTotal: not configured (domain security checks will skip VirusTotal reputation)")

    if settings.OPENPHISH_FEED_URL:
        logger.info(f"  ✓ OpenPhish feed: CONFIGURED (phishing detection enabled)")
    else:
        logger.info(f"  ⊘ OpenPhish feed: not configured (phishing detection will skip OpenPhish checks)")

    if settings.REDDIT_USER_AGENT:
        logger.info(f"  ✓ Reddit User-Agent: CONFIGURED (social verification enabled)")
    else:
        logger.info(f"  ⊘ Reddit User-Agent: not configured (Reddit propagation analysis disabled)")

    # API timeouts & behavior
    logger.info(f"\n[API TIMEOUTS & BEHAVIOR]")
    logger.info(f"  News search: {settings.API_TIMEOUT_NEWS_SEARCH}s")
    logger.info(f"  Gemini calls: {settings.API_TIMEOUT_GEMINI}s")
    logger.info(f"  Reddit API: {settings.API_TIMEOUT_REDDIT}s")
    logger.info(f"  Domain security checks: {settings.API_TIMEOUT_DOMAIN_SECURITY}s")
    logger.info(f"  Route timeouts: verify-claim={settings.ROUTE_TIMEOUT_VERIFY_CLAIM}s, analysis={settings.ROUTE_TIMEOUT_ANALYSIS}s")
    logger.info(f"  Retry policy: max {settings.API_RETRY_MAX_ATTEMPTS} attempts with {settings.API_RETRY_BACKOFF_SECONDS}s backoff")

    # Rate limiting
    logger.info(f"\n[RATE LIMITING]")
    if settings.RATE_LIMIT_ENABLED:
        logger.info(f"  Status: ENABLED ({settings.RATE_LIMIT_WINDOW_SECONDS}s window)")
        logger.info(f"    /verify-claim: {settings.RATE_LIMIT_VERIFY_PER_WINDOW} req/window")
        logger.info(f"    /analysis: {settings.RATE_LIMIT_ANALYSIS_PER_WINDOW} req/window")
        logger.info(f"    /trending: {settings.RATE_LIMIT_TRENDING_PER_WINDOW} req/window")
    else:
        logger.info(f"  Status: DISABLED (development mode only)")

    logger.info("\n" + "=" * 70 + "\n")
