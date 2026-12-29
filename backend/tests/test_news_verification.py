from app.config import settings
from app.services.news_verification import _similarity_details, fetch_trending_daily_news, search_news_sources
from requests import HTTPError, RequestException


class _FakeResponse:
    def __init__(self, payload, status_code=200):
        self._payload = payload
        self.status_code = status_code
        self.content = b"<rss><channel></channel></rss>"

    def raise_for_status(self):
        if self.status_code >= 400:
            raise HTTPError(f"HTTP {self.status_code}")

    def json(self):
        return self._payload


def test_search_news_sources_success(monkeypatch) -> None:
    monkeypatch.setattr(settings, "NEWSAPI_KEY", "demo-key")

    payload = {
        "articles": [
            {
                "source": {"name": "Reuters"},
                "title": "City says water supply is safe",
                "description": "Authorities deny poisoning rumors",
                "url": "https://example.com/reuters-1",
            },
            {
                "source": {"name": "Local News"},
                "title": "Sports update",
                "description": "Team wins match",
                "url": "https://example.com/local-2",
            },
        ]
    }

    def _fake_get(*args, **kwargs):
        return _FakeResponse(payload)

    monkeypatch.setattr("app.services.news_verification.requests.get", _fake_get)

    result = search_news_sources("city water supply poisoned")

    assert result["articles_found"] == 2
    sources = [article["source"] for article in result["articles"]]
    assert "Reuters" in sources
    assert "Local News" in sources
    assert "similarity_score" in result["articles"][0]
    assert "semantic_relevance_score" in result["articles"][0]
    assert "stance_label" in result["articles"][0]


def test_search_news_sources_missing_key(monkeypatch) -> None:
    monkeypatch.setattr(settings, "NEWSAPI_KEY", "")
    monkeypatch.setattr(
        "app.services.news_verification.search_google_fact_check_sources",
        lambda _claim_text: {"articles_found": 0, "articles": []},
    )
    monkeypatch.setattr("app.services.news_verification._collect_trusted_rss_articles", lambda _claim_text, limit=12: [])

    result = search_news_sources("test claim")

    assert result["articles_found"] == 0
    assert result["articles"] == []
    assert "pipeline_warnings" in result
    assert any("NewsAPI is not configured" in warning for warning in result["pipeline_warnings"])


def test_search_news_sources_request_failure(monkeypatch) -> None:
    monkeypatch.setattr(settings, "NEWSAPI_KEY", "demo-key")
    monkeypatch.setattr(
        "app.services.news_verification.search_google_fact_check_sources",
        lambda _claim_text: {"articles_found": 0, "articles": []},
    )
    monkeypatch.setattr("app.services.news_verification._collect_trusted_rss_articles", lambda _claim_text, limit=12: [])

    def _fake_get(*args, **kwargs):
        raise RequestException("network down")

    monkeypatch.setattr("app.services.news_verification.requests.get", _fake_get)

    result = search_news_sources("test claim")

    assert result["articles_found"] == 0
    assert result["articles"] == []
    assert "pipeline_warnings" in result
    assert any("NewsAPI request failed" in warning for warning in result["pipeline_warnings"])


def test_search_news_sources_prioritizes_factcheck_and_rss_before_newsapi(monkeypatch) -> None:
    monkeypatch.setattr(settings, "GOOGLE_FACT_CHECK_API_KEY", "fact-key")
    monkeypatch.setattr(settings, "NEWSAPI_KEY", "news-key")

    def _fake_factcheck_search(claim_text: str):
        return {
            "articles_found": 1,
            "articles": [
                {
                    "source": "PolitiFact",
                    "title": f"Fact check: {claim_text}",
                    "description": "Claim rated false",
                    "url": "https://factcheck.example/1",
                    "fact_check_rating": "False",
                }
            ],
        }

    monkeypatch.setattr("app.services.news_verification.search_google_fact_check_sources", _fake_factcheck_search)
    monkeypatch.setattr(
        "app.services.news_verification._collect_trusted_rss_articles",
        lambda claim_text, limit=12: [
            {
                "source": "Reuters",
                "title": "Trusted RSS update",
                "description": "Trusted report",
                "url": "https://rss.example/1",
                "published_at": "2026-03-17T08:00:00Z",
                "similarity_score": 82,
                "semantic_relevance_score": 84,
                "stance_label": "supports",
                "stance_confidence": 0.9,
                "source_priority": 1,
                "source_family": "rss",
            }
        ],
    )

    def _fake_get(url, params=None, timeout=None, headers=None):
        if "factchecktools.googleapis.com" in url:
            return _FakeResponse({"claims": []})
        if "newsapi.org" in url:
            return _FakeResponse(
                {
                    "articles": [
                        {
                            "source": {"name": "Local News"},
                            "title": "NewsAPI fallback story",
                            "description": "Fallback article",
                            "url": "https://newsapi.example/1",
                        }
                    ]
                }
            )
        return _FakeResponse({})

    monkeypatch.setattr("app.services.news_verification.requests.get", _fake_get)

    result = search_news_sources("city water supply poisoned")

    assert result["articles_found"] == 3
    assert result["articles"][0]["source"] == "PolitiFact"
    assert result["articles"][0]["source_family"] == "fact_check"
    assert result["articles"][1]["source"] == "Reuters"
    assert result["articles"][1]["source_family"] == "rss"
    assert result["articles"][2]["source"] == "Local News"
    assert result["articles"][2]["source_family"] == "newsapi"


def test_fetch_trending_daily_news_filters_strict_category(monkeypatch) -> None:
    monkeypatch.setattr(
        "app.services.news_verification._fetch_region_rss",
        lambda region_code, category=None: [
            {
                "source": "Reuters",
                "title": "AI startup unveils new semiconductor platform",
                "description": "Technology firms race to build faster AI chips",
                "url": "https://example.com/tech-story",
                "published_at": "2026-03-17T08:00:00Z",
                "region": region_code.upper(),
                "category": "technology",
            },
            {
                "source": "Reuters",
                "title": "National team wins football championship final",
                "description": "Sports fans celebrate a dramatic tournament finish",
                "url": "https://example.com/sports-story",
                "published_at": "2026-03-17T09:00:00Z",
                "region": region_code.upper(),
                "category": "sports",
            },
        ],
    )

    result = fetch_trending_daily_news(limit=10, country="in", category="technology", local_country="in")

    assert result["category"] == "technology"
    assert result["articles_found"] == 1
    assert result["articles"][0]["category"] == "technology"
    assert "AI startup" in result["articles"][0]["title"]


def test_fetch_trending_daily_news_classifies_general_when_no_specific_category(monkeypatch) -> None:
    monkeypatch.setattr(
        "app.services.news_verification._fetch_region_rss",
        lambda region_code, category=None: [
            {
                "source": "Reuters",
                "title": "Prime minister addresses parliament after summit",
                "description": "Officials outlined the latest policy priorities in the capital",
                "url": "https://example.com/general-story",
                "published_at": "2026-03-17T10:00:00Z",
                "region": region_code.upper(),
            },
            {
                "source": "Reuters",
                "title": "Hospital expands vaccine trial across three cities",
                "description": "Researchers expect the health study to continue this year",
                "url": "https://example.com/health-story",
                "published_at": "2026-03-17T11:00:00Z",
                "region": region_code.upper(),
            },
        ],
    )

    result = fetch_trending_daily_news(limit=10, country="in", category="general", local_country="in")

    assert result["category"] == "general"
    assert result["articles_found"] == 1
    assert result["articles"][0]["category"] == "general"
    assert "parliament" in result["articles"][0]["title"].lower()


def test_similarity_details_downgrades_contradictory_match() -> None:
    claim = "the who has officially declared a new global pandemic in 2026"
    supportive = _similarity_details(
        claim,
        "WHO officially announced new pandemic measures for 2026 and confirmed the global advisory.",
    )
    contradictory = _similarity_details(
        claim,
        "WHO denies this rumor and says there is no evidence of a new global pandemic declaration in 2026.",
    )

    assert supportive["stance_label"] in {"supports", "related"}
    assert contradictory["stance_label"] == "contradicts"
    assert supportive["similarity_score"] > contradictory["similarity_score"]
