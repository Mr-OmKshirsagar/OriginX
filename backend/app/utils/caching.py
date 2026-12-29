"""Caching and latency control utilities for OriginX backend."""

import hashlib
import time
import logging
from typing import Any, Callable, TypeVar, Optional
from functools import wraps
from datetime import datetime, timedelta

from app.config import settings

logger = logging.getLogger(__name__)

T = TypeVar("T")

# Simple in-memory cache for claim results (can be upgraded to Redis)
_CLAIM_CACHE: dict[str, tuple[Any, float]] = {}
_CACHE_LOCK = {}


def _hash_claim(claim_text: str, language: str = "en", scope: str = "verify-claim") -> str:
    """Generate cache key for claim verification."""
    key_text = f"{scope}:{claim_text}:{language}"
    return hashlib.sha256(key_text.encode()).hexdigest()


def get_cached_claim_result(
    claim_text: str, language: str = "en", scope: str = "verify-claim"
) -> Optional[dict[str, Any]]:
    """Retrieve cached claim verification result.
    
    Returns None if not in cache or cache expired.
    """
    if not settings.CACHE_ENABLE_CLAIMS:
        return None
    
    cache_key = _hash_claim(claim_text, language, scope)
    
    if cache_key in _CLAIM_CACHE:
        result, timestamp = _CLAIM_CACHE[cache_key]
        age_seconds = time.time() - timestamp
        
        if age_seconds < settings.CACHE_TTL_CLAIMS_SECONDS:
            logger.debug(f"✓ Cache hit for claim (age: {age_seconds:.1f}s)")
            return result
        else:
            # Expired, remove from cache
            del _CLAIM_CACHE[cache_key]
            logger.debug(f"✓ Cache expired for claim (age: {age_seconds:.1f}s)")
    
    return None


def set_cached_claim_result(
    claim_text: str, result: dict[str, Any], language: str = "en", scope: str = "verify-claim"
) -> None:
    """Store claim verification result in cache."""
    if not settings.CACHE_ENABLE_CLAIMS:
        return
    
    cache_key = _hash_claim(claim_text, language, scope)
    _CLAIM_CACHE[cache_key] = (result, time.time())
    logger.debug(f"✓ Cached claim result (key: {cache_key[:16]}...)")


def clear_claim_cache() -> None:
    """Clear all cached claims."""
    _CLAIM_CACHE.clear()
    logger.info("✓ Cleared all cached claims")


def timeout_decorator(
    timeout_seconds: int,
    operation_name: str = "operation"
) -> Callable:
    """Decorator to enforce timeout on function execution.
    
    Note: On Windows, thread-based timeout is limited. This decorator
    tracks elapsed time and logs warnings.
    """
    def decorator(func: Callable[..., T]) -> Callable[..., T]:
        @wraps(func)
        def wrapper(*args: Any, **kwargs: Any) -> T:
            start_time = time.time()
            try:
                result = func(*args, **kwargs)
                elapsed = time.time() - start_time
                
                if elapsed > timeout_seconds:
                    logger.warning(
                        f"⚠ {operation_name} exceeded timeout: "
                        f"{elapsed:.1f}s > {timeout_seconds}s"
                    )
                else:
                    logger.debug(
                        f"✓ {operation_name} completed in {elapsed:.1f}s "
                        f"(timeout: {timeout_seconds}s)"
                    )
                
                return result
            except Exception as e:
                elapsed = time.time() - start_time
                logger.error(
                    f"✗ {operation_name} failed after {elapsed:.1f}s: {e}"
                )
                raise
        
        return wrapper
    return decorator


def retry_decorator(
    max_attempts: int = 2,
    backoff_seconds: int = 1,
    operation_name: str = "operation"
) -> Callable:
    """Decorator to add retry logic with exponential backoff."""
    def decorator(func: Callable[..., T]) -> Callable[..., T]:
        @wraps(func)
        def wrapper(*args: Any, **kwargs: Any) -> T:
            last_exception = None
            
            for attempt in range(1, max_attempts + 1):
                try:
                    result = func(*args, **kwargs)
                    if attempt > 1:
                        logger.info(
                            f"✓ {operation_name} succeeded on attempt {attempt}/{max_attempts}"
                        )
                    return result
                except Exception as e:
                    last_exception = e
                    
                    if attempt < max_attempts:
                        wait_time = backoff_seconds * (2 ** (attempt - 1))
                        logger.warning(
                            f"⚠ {operation_name} attempt {attempt}/{max_attempts} failed: {e}. "
                            f"Retrying in {wait_time}s..."
                        )
                        time.sleep(wait_time)
                    else:
                        logger.error(
                            f"✗ {operation_name} failed all {max_attempts} attempts"
                        )
            
            if last_exception:
                raise last_exception
            
            raise RuntimeError(f"{operation_name} failed")
        
        return wrapper
    return decorator
