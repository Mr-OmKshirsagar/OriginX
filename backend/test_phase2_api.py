#!/usr/bin/env python
"""Test Phase 2 improvements via live API endpoint."""

import requests
import json

BASE_URL = "http://127.0.0.1:8000"

def test_verify_claim_endpoint():
    """Test /verify-claim endpoint with Phase 2 improvements."""
    print("\n[API TEST 1: /verify-claim Endpoint]")
    
    payload = {
        "text": "Vaccines are safe and effective",
        "language": "en"
    }
    
    try:
        response = requests.post(
            f"{BASE_URL}/verify-claim",
            json=payload,
            timeout=30
        )
        
        if response.status_code != 200:
            print(f"✗ Endpoint returned {response.status_code}")
            print(f"  Response: {response.text}")
            return False
        
        result = response.json()
        
        # Verify response structure
        required_fields = [
            "status", "claim", "verification_result", "verdict",
            "credibility_score", "summary", "articles_found"
        ]
        
        for field in required_fields:
            if field not in result:
                print(f"✗ Missing required field: {field}")
                return False
        
        print(f"✓ Status: {result['status']}")
        print(f"✓ Claim: {result['claim']}")
        print(f"✓ Verdict: {result['verdict']}")
        print(f"✓ Credibility Score: {result['credibility_score']}%")
        print(f"✓ Articles Found: {result['articles_found']}")
        if "language_used" in result:
            print(f"✓ Language Used: {result['language_used']}")
        
        return True
    except Exception as e:
        print(f"✗ Error: {e}")
        return False

def test_health_endpoint():
    """Test health endpoint."""
    print("\n[API TEST 2: /health Endpoint]")
    
    try:
        response = requests.get(f"{BASE_URL}/health", timeout=5)
        if response.status_code == 200:
            print(f"✓ Health check passed: {response.json()}")
            return True
        else:
            print(f"✗ Health check failed: {response.status_code}")
            return False
    except Exception as e:
        print(f"✗ Error: {e}")
        return False

def run_api_tests():
    """Run API tests."""
    print("\n" + "="*70)
    print("PHASE 2 API INTEGRATION TEST")
    print("="*70)
    
    tests = [
        test_health_endpoint,
        test_verify_claim_endpoint,
    ]
    
    passed = 0
    failed = 0
    
    for test in tests:
        try:
            if test():
                passed += 1
            else:
                failed += 1
        except Exception as e:
            failed += 1
            print(f"✗ Test error: {e}")
    
    print("\n" + "="*70)
    if failed == 0:
        print(f"✓ ALL {passed} API TESTS PASSED")
        print("="*70)
        print("\n✅ Backend is fully operational with Phase 2 improvements!")
        return True
    else:
        print(f"✗ {failed} test(s) failed, {passed} passed")
        print("="*70)
        return False

if __name__ == "__main__":
    import sys
    success = run_api_tests()
    sys.exit(0 if success else 1)
