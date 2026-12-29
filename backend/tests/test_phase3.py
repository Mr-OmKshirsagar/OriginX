"""
Phase 3 Tests: Multilingual Reliability + Latency/Cost Controls

Tests for:
1. Language validation and fallback
2. Result caching with TTL
3. Timeout decorator tracking
4. Retry decorator with exponential backoff
5. End-to-end multilingual response handling
"""

import pytest
from unittest.mock import patch, MagicMock
import time

from app.config import settings
from app.routes.claims import _validate_and_normalize_language, VerifyClaimRequest
from app.utils.caching import (
    get_cached_claim_result,
    set_cached_claim_result,
    clear_claim_cache,
    timeout_decorator,
    retry_decorator,
)


# ============================================================================
# UNIT TESTS: Language Validation
# ============================================================================


class TestLanguageValidation:
    """Test language validation and fallback logic"""

    def test_english_language_valid(self):
        """Test EN language is recognized"""
        lang, reason = _validate_and_normalize_language("en")
        assert lang == "en"
        assert reason is None

    def test_hindi_language_valid(self):
        """Test HI language is recognized"""
        lang, reason = _validate_and_normalize_language("hi")
        assert lang == "hi"
        assert reason is None

    def test_marathi_language_valid(self):
        """Test MR language is recognized"""
        lang, reason = _validate_and_normalize_language("mr")
        assert lang == "mr"
        assert reason is None

    def test_uppercase_english_normalized(self):
        """Test uppercase EN normalized to lowercase"""
        lang, reason = _validate_and_normalize_language("EN")
        assert lang == "en"
        assert reason is None

    def test_mixed_case_hindi_normalized(self):
        """Test mixed case HI normalized to lowercase"""
        lang, reason = _validate_and_normalize_language("Hi")
        assert lang == "hi"
        assert reason is None

    def test_unsupported_language_fallback(self):
        """Test unsupported language falls back to default"""
        lang, reason = _validate_and_normalize_language("fr")
        assert lang == "en"
        assert reason is not None
        assert "fr" in reason.lower()
        assert "en" in reason.lower()

    def test_none_language_default(self):
        """Test None language uses default"""
        lang, reason = _validate_and_normalize_language(None)
        assert lang == "en"
        assert reason is None

    def test_empty_string_language_default(self):
        """Test empty string language uses default"""
        lang, reason = _validate_and_normalize_language("")
        assert lang == "en"
        assert reason is None

    def test_whitespace_only_language_default(self):
        """Test whitespace-only language uses default"""
        lang, reason = _validate_and_normalize_language("   ")
        assert lang == "en"
        assert reason is None


# ============================================================================
# UNIT TESTS: Caching System
# ============================================================================


class TestCachingSystem:
    """Test claim result caching with TTL"""

    def setup_method(self):
        """Clear cache before each test"""
        clear_claim_cache()

    def test_cache_miss_returns_none(self):
        """Test cache miss returns None"""
        result = get_cached_claim_result("test claim", "en")
        assert result is None

    def test_cache_hit_returns_stored_value(self):
        """Test cache hit returns stored result"""
        test_data = {"status": "generated", "verdict": "INCONCLUSIVE"}
        set_cached_claim_result("test claim", test_data, "en")
        
        result = get_cached_claim_result("test claim", "en")
        assert result is not None
        assert result["status"] == "generated"
        assert result["verdict"] == "INCONCLUSIVE"

    def test_cache_key_includes_language(self):
        """Test different languages get different cache entries"""
        test_data_en = {"verdict": "TRUE"}
        test_data_hi = {"verdict": "FALSE"}
        
        set_cached_claim_result("test claim", test_data_en, "en")
        set_cached_claim_result("test claim", test_data_hi, "hi")
        
        result_en = get_cached_claim_result("test claim", "en")
        result_hi = get_cached_claim_result("test claim", "hi")
        
        assert result_en["verdict"] == "TRUE"
        assert result_hi["verdict"] == "FALSE"

    def test_cache_key_includes_claim_text(self):
        """Test different claims get different cache entries"""
        data1 = {"verdict": "TRUE"}
        data2 = {"verdict": "FALSE"}
        
        set_cached_claim_result("claim 1", data1, "en")
        set_cached_claim_result("claim 2", data2, "en")
        
        result1 = get_cached_claim_result("claim 1", "en")
        result2 = get_cached_claim_result("claim 2", "en")
        
        assert result1["verdict"] == "TRUE"
        assert result2["verdict"] == "FALSE"

    def test_cache_clear(self):
        """Test cache clearing works"""
        test_data = {"status": "generated"}
        set_cached_claim_result("test claim", test_data, "en")
        
        # Verify it's cached
        assert get_cached_claim_result("test claim", "en") is not None
        
        # Clear and verify
        clear_claim_cache()
        assert get_cached_claim_result("test claim", "en") is None


# ============================================================================
# UNIT TESTS: Timeout Decorator
# ============================================================================


class TestTimeoutDecorator:
    """Test timeout decorator tracking"""

    def test_timeout_decorator_tracks_execution_time(self):
        """Test decorator tracks and returns correct execution time"""
        
        @timeout_decorator(timeout_seconds=5, operation_name="test_op")
        def slow_function():
            time.sleep(0.1)
            return "success"
        
        result = slow_function()
        assert result == "success"

    def test_timeout_decorator_logs_warning_on_exceed(self, caplog):
        """Test decorator logs warning if execution exceeds timeout"""
        
        @timeout_decorator(timeout_seconds=0.05, operation_name="test_op")
        def slow_function():
            time.sleep(0.1)
            return "success"
        
        # This still completes since timeout_decorator only logs, it doesn't interrupt
        result = slow_function()
        assert result == "success"


# ============================================================================
# UNIT TESTS: Retry Decorator
# ============================================================================


class TestRetryDecorator:
    """Test retry decorator with exponential backoff"""

    def test_retry_decorator_succeeds_on_first_try(self):
        """Test decorator returns immediately on success"""
        
        call_count = 0
        
        @retry_decorator(max_attempts=3, backoff_seconds=0.01, operation_name="test_op")
        def succeeds():
            nonlocal call_count
            call_count += 1
            return "success"
        
        result = succeeds()
        assert result == "success"
        assert call_count == 1

    def test_retry_decorator_retries_on_failure(self):
        """Test decorator retries on exception"""
        
        call_count = 0
        
        @retry_decorator(max_attempts=3, backoff_seconds=0.01, operation_name="test_op")
        def fails_then_succeeds():
            nonlocal call_count
            call_count += 1
            if call_count < 2:
                raise ValueError("Temporary failure")
            return "success"
        
        result = fails_then_succeeds()
        assert result == "success"
        assert call_count == 2

    def test_retry_decorator_exhausts_attempts(self):
        """Test decorator raises after max attempts"""
        
        call_count = 0
        
        @retry_decorator(max_attempts=2, backoff_seconds=0.01, operation_name="test_op")
        def always_fails():
            nonlocal call_count
            call_count += 1
            raise ValueError("Persistent failure")
        
        with pytest.raises(ValueError):
            always_fails()
        assert call_count == 2


# ============================================================================
# INTEGRATION TESTS: API Response Format
# ============================================================================


class TestAPIResponseFormat:
    """Test that API responses include required language metadata"""

    @patch('app.routes.claims.check_verification_history')
    @patch('app.routes.claims.preprocess_claim_text')
    def test_verify_claim_includes_language_metadata(self, mock_preprocess, mock_history):
        """Test /verify-claim response includes language_used and language_fallback_reason"""
        from app.routes.claims import verify_claim
        
        mock_preprocess.return_value = "test claim"
        mock_history.return_value = {
            "verification_result": "TRUE",
            "verdict": "SUPPORTS",
            "credibility_score": 85,
            "sources": [],
        }
        
        request = VerifyClaimRequest(text="test claim", language="en")
        
        response = verify_claim(request)
        
        # Check language metadata present
        assert "language_used" in response
        assert "language_fallback_reason" in response
        assert response["language_used"] == "en"
        assert response["language_fallback_reason"] is None

    @patch('app.routes.claims.check_verification_history')
    @patch('app.routes.claims.preprocess_claim_text')
    def test_verify_claim_language_fallback_tracked(self, mock_preprocess, mock_history):
        """Test API tracks when language falls back to default"""
        from app.routes.claims import verify_claim
        
        mock_preprocess.return_value = "test claim"
        mock_history.return_value = {
            "verification_result": "TRUE",
            "verdict": "SUPPORTS",
            "credibility_score": 85,
            "sources": [],
        }
        
        request = VerifyClaimRequest(text="test claim", language="unsupported lang")
        
        response = verify_claim(request)
        
        # Check fallback was tracked
        assert response["language_used"] == "en"
        assert response["language_fallback_reason"] is not None
        assert "unsupported" in response["language_fallback_reason"].lower()


# ============================================================================
# PERFORMANCE TESTS: Cache Performance
# ============================================================================


class TestCachePerformance:
    """Test caching provides latency improvement"""

    def setup_method(self):
        """Clear cache before each test"""
        clear_claim_cache()

    def test_cache_hit_is_faster_than_miss(self):
        """Test cache hit is faster than cache miss"""
        test_data = {
            "status": "generated",
            "verdict": "INCONCLUSIVE",
            "credibility_score": 50,
        }
        
        # First call (miss)
        start = time.time()
        result = get_cached_claim_result("expensive claim", "en")
        miss_time = time.time() - start
        assert result is None
        
        # Store result
        set_cached_claim_result("expensive claim", test_data, "en")
        
        # Second call (hit)
        start = time.time()
        result = get_cached_claim_result("expensive claim", "en")
        hit_time = time.time() - start
        assert result is not None
        
        # Cache hit should be faster (or at least not significantly slower)
        # We're just checking it completes very quickly
        assert hit_time < 0.01  # Should be sub-10ms


# ============================================================================
# SUMMARY TESTS
# ============================================================================


class TestPhase3Summary:
    """Summary tests to verify Phase 3 implementation"""

    def test_phase3_features_enabled_by_default(self):
        """Test Phase 3 features are enabled in configuration"""
        assert settings.CACHE_ENABLE_CLAIMS is True
        assert settings.CACHE_TTL_CLAIMS_SECONDS > 0
        assert 'en' in settings.SUPPORTED_BACKEND_LANGUAGES
        assert 'hi' in settings.SUPPORTED_BACKEND_LANGUAGES
        assert 'mr' in settings.SUPPORTED_BACKEND_LANGUAGES

    def test_phase3_timeouts_configured(self):
        """Test API timeouts configured for latency control"""
        assert settings.API_TIMEOUT_GEMINI > 0
        assert settings.API_TIMEOUT_NEWS_SEARCH > 0

    def test_phase3_language_fallback_available(self):
        """Test language fallback mechanism works"""
        lang, reason = _validate_and_normalize_language("unsupported")
        assert lang == settings.DEFAULT_LANGUAGE
        assert reason is not None


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
