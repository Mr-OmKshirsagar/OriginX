import unicodedata
import re
from typing import Any


def preprocess_claim_text(text: str) -> str:
    """Basic preprocessing: normalization, lowercasing, whitespace cleanup."""
    normalized = unicodedata.normalize("NFKC", text)
    normalized = " ".join(normalized.split())
    normalized = normalized.lower()
    return normalized


def extract_entities_from_text(text: str) -> dict[str, Any]:
    """Extract claim features for enhanced matching and stance detection.
    
    Returns:
        Dictionary with:
        - uppercase_sequences: words that appear in all caps (e.g., "COVID-19", "USA")
        - numeric_entities: extracted numbers and percentages
        - date_candidates: potential dates in various formats
        - key_terms: filtered non-stopword terms for matching
    """
    text_lower = text.lower()
    
    # Extract uppercase/acronyms from original text (before lowercasing)
    uppercase_sequences = set()
    for match in re.finditer(r"\b[A-Z][A-Z0-9]*(?:\-[A-Z0-9]+)*\b", text):
        uppercase_sequences.add(match.group().lower())
    
    # Extract numbers and percentages
    numeric_entities = []
    for match in re.finditer(r"\b\d+(?:[.,]\d+)*(?:%|percent)?\b", text):
        numeric_entities.append(match.group())
    
    # Extract potential dates (YYYY-MM-DD, DD/MM/YYYY, Month Year, etc.)
    date_candidates = []
    date_patterns = [
        r"\d{4}-\d{2}-\d{2}",  # YYYY-MM-DD
        r"\d{1,2}/\d{1,2}/\d{4}",  # DD/MM/YYYY or MM/DD/YYYY
        r"(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2},?\s+\d{4}",  # Month DD, YYYY
        r"\d{1,2}\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{4}",  # DD Month YYYY
    ]
    for pattern in date_patterns:
        for match in re.finditer(pattern, text_lower):
            date_candidates.append(match.group())
    
    # Extract key terms (non-stopwords, longer than 2 chars)
    stopwords = {
        "a", "an", "and", "are", "as", "at", "be", "by", "for", "from",
        "has", "have", "in", "is", "it", "of", "on", "or", "that", "the",
        "to", "was", "were", "will", "with", "i", "you", "he", "she", "we", "they"
    }
    key_terms = set()
    for word in re.findall(r"\b[a-z0-9]+\b", text_lower):
        if len(word) > 2 and word not in stopwords:
            key_terms.add(word)
    
    # Normalize common aliases (e.g., "covid" -> "covid-19", "usa" -> "us")
    alias_map = {
        "covid": "covid-19",
        "coronavirus": "covid-19",
        "vaccination": "vaccine",
        "vaccines": "vaccine",
        "usa": "us",
        "united states": "us",
        "uk": "united kingdom",
    }
    normalized_aliases = set()
    for term in key_terms:
        if term in alias_map:
            normalized_aliases.add(alias_map[term])
        normalized_aliases.add(term)
    
    return {
        "uppercase_sequences": sorted(list(uppercase_sequences)),
        "numeric_entities": numeric_entities,
        "date_candidates": sorted(list(set(date_candidates))),
        "key_terms": sorted(list(key_terms)),
        "normalized_aliases": sorted(list(normalized_aliases)),
    }
