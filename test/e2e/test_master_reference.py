import pytest
import requests
import json
import sqlite3
import os

import jwt
import datetime

API_URL = "http://localhost:8080/api/v1"
DB_PATH = r"s:\isislab\opensylab.db"
JWT_SECRET = "12345678901234567890123456789012"

def get_auth_token():
    return "osl_testkey123"

@pytest.fixture
def api_headers():
    return {"X-API-Key": "osl_testkey123", "Content-Type": "application/json"}

def test_reference_snapshot(api_headers):
    # 1. Ensure a patient and sample exist
    resp = requests.get(f"{API_URL}/patients", headers=api_headers)
    assert resp.status_code == 200
    patients = resp.json().get("data", [])
    if len(patients) == 0:
        pytest.skip("No patients in DB to test with")
        
    patient_id = patients[0]["patient_id"]
    
    # 2. Find a sample
    resp = requests.get(f"{API_URL}/samples", headers=api_headers)
    samples = resp.json().get("data", [])
    if len(samples) == 0:
        pytest.skip("No samples in DB to test with")
        
    sample_id = samples[0]["sample_id"]
    
    # 3. Create an order with a known test ID
    resp = requests.get(f"{API_URL}/catalog/tests", headers=api_headers)
    tests = resp.json().get("data", [])
    assert len(tests) > 0, "No tests in catalog"
    test_id = tests[0]["id"]
    
    import uuid
    unique_id = str(uuid.uuid4())[:8]
    order_data = {
        "order_id": f"ORD-TEST-{unique_id}",
        "sample_id": sample_id,
        "test_type": "CLINICAL_CHEMISTRY",
        "test_definition_ids": [test_id]
    }
    resp = requests.post(f"{API_URL}/orders", headers=api_headers, json=order_data)
    assert resp.status_code in [200, 201], f"Order creation failed: {resp.text}"
    numeric_order_id = resp.json()["data"]["id"]
    
    # Update order to IN_PROGRESS
    string_order_id = order_data["order_id"]
    resp_put = requests.put(f"{API_URL}/orders/{string_order_id}", headers=api_headers, json={"status": "IN_PROGRESS", "sample_id": sample_id, "test_type": "CLINICAL_CHEMISTRY"})
    assert resp_put.status_code in [200, 201, 204], f"Failed to update order status: {resp_put.text}"
    
    # 4. Create the result
    result_id = f"RES-TEST-{str(uuid.uuid4())[:8]}"
    result_data = {
        "result_id": result_id,
        "order_id": str(numeric_order_id),
        "test_definition_id": str(test_id),
        "test_parameter": "TEST",
        "value": "90",
        "unit": "mg/dL"
    }
    resp = requests.post(f"{API_URL}/results", headers=api_headers, json=result_data)
    assert resp.status_code in [200, 201], f"Failed to create result: {resp.text}"
    
    # Review
    resp = requests.post(f"{API_URL}/results/{result_id}/review", headers=api_headers)
    assert resp.status_code == 200, f"Review failed: {resp.text}"
    
    # Validate
    resp = requests.post(f"{API_URL}/results/{result_id}/validate", headers=api_headers)
    assert resp.status_code == 200, f"Validate failed: {resp.text}"
    
    # Release
    resp = requests.post(f"{API_URL}/results/{result_id}/release", headers=api_headers)
    assert resp.status_code == 200, f"Release failed: {resp.text}"
    
    data = resp.json()["data"]
    print("Validated Result Data:", data)
    
    # Check that snapshot fields are present
    assert "reference_interval_id" in data
    assert "reference_interval_version" in data


def test_34_to_48_printing_and_history():
    print("--- Running Print & History E2E Tests (34-48) ---")
    
    # Using API Key for auth
    api_headers = {"X-API-Key": "osl_testkey123", "Content-Type": "application/json"}
    
    # 1. Test 34-37: Create a report version via API
    order_id = "1" # Assuming order 1 exists
    
    report_data = {
        "type": "LAB_REPORT",
        "entity_id": order_id,
        "template_id": "standard_v1",
        "status": "FINAL",
        "version": "1",
        "report_data": '{"patient": {"name": "Test"}}'
    }
    
    resp = requests.post(f"{API_URL}/reports", headers=api_headers, json=report_data)
    assert resp.status_code in [200, 201], f"Failed to create report version: {resp.text}"
    
    # Fetch report versions
    resp = requests.get(f"{API_URL}/reports/{order_id}/versions", headers=api_headers)
    assert resp.status_code == 200, f"Failed to fetch versions: {resp.text}"
    versions = resp.json()["data"]
    assert len(versions) >= 1, "Expected at least 1 version"
    
    # 2. Test 38-41: Navigate to Patient History and apply filters
    # Assuming patient 1 exists
    patient_id = "1"
    resp = requests.get(f"{API_URL}/patients/{patient_id}/history?date_from=2020-01-01&test_definition_id=1", headers=api_headers)
    assert resp.status_code == 200, f"Failed to fetch history: {resp.text}"
    
    # 3. Test 48: Audit Log
    audit_data = {
        "action": "EXPORT",
        "entity_type": "ORDER",
        "entity_id": order_id,
        "details": "Printed lab report"
    }
    resp = requests.post(f"{API_URL}/audit", headers=api_headers, json=audit_data)
    assert resp.status_code in [200, 201], f"Failed to log audit: {resp.text}"
    
    print("Tests 34-48 Passed!")
    
if __name__ == "__main__":
    import sys
    try:
        test_34_to_48_printing_and_history()
    except Exception as e:
        print(f"Error: {e}")
        sys.exit(1)
