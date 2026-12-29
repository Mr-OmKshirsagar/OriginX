#!/usr/bin/env python
"""Debug script to identify the 500 error."""

import sys
sys.path.insert(0, '.')

from app.config import settings
from app.utils.text_processing import preprocess_claim_text, extract_entities_from_text
from app.services.news_verification import _similarity_details, _detect_stance, _semantic_relevance_score

print("\n[DEBUG: Testing Phase 2 Functions]")

# Test 1: _similarity_details
print("\n1. Testing _similarity_details...")
try:
    claim = "vaccines are safe"
    article = "Study confirms vaccines are safe and effective"
    result = _similarity_details(claim, article)
    print(f"   ✓ Result: {result}")
except Exception as e:
    print(f"   ✗ Error: {e}")
    import traceback
    traceback.print_exc()

# Test 2: _detect_stance
print("\n2. Testing _detect_stance...")
try:
    claim = "test claim"
    article = "test article"
    stance, conf = _detect_stance(claim, article)
    print(f"   ✓ Stance: {stance}, Confidence: {conf}")
except Exception as e:
    print(f"   ✗ Error: {e}")
    import traceback
    traceback.print_exc()

# Test 3: _semantic_relevance_score
print("\n3. Testing _semantic_relevance_score...")
try:
    score = _semantic_relevance_score("test claim", "test article")
    print(f"   ✓ Score: {score}")
except Exception as e:
    print(f"   ✗ Error: {e}")
    import traceback
    traceback.print_exc()

# Test 4: extract_entities_from_text
print("\n4. Testing extract_entities_from_text...")
try:
    entities = extract_entities_from_text("COVID-19 affects 95% of population")
    print(f"   ✓ Entities extracted: {len(entities)} keys")
except Exception as e:
    print(f"   ✗ Error: {e}")
    import traceback
    traceback.print_exc()

# Test 5: Verify settings loaded
print("\n5. Checking settings...")
try:
    print(f"   ✓ Support cues: {len(settings.NLP_STANCE_SUPPORT_CUES)}")
    print(f"   ✓ Contradiction cues: {len(settings.NLP_STANCE_CONTRADICTION_CUES)}")
    print(f"   ✓ Embeddings enabled: {settings.NLP_ENABLE_EMBEDDINGS_RERANK}")
except Exception as e:
    print(f"   ✗ Error: {e}")

print("\n[DEBUG COMPLETE]\n")
