import time
import uuid
import jwt
from datetime import datetime, timedelta, timezone
from locust import HttpUser, task, between, events
from faker import Faker
import random

fake = Faker()

class LabTechnician(HttpUser):
    wait_time = between(1, 5) # Simulate think time between 1 and 5 seconds
    
    def on_start(self):
        """Called when a Locust user starts before any task is scheduled."""
        # 1. Authentication
        self.login()

    def login(self):
        # We use a long-lived JWT directly as we are stress testing the API endpoints
        # rather than the UI login mechanism itself, ensuring we hit the core lab engine.
        secret = "12345678901234567890123456789012"
        payload = {
            "userId": "1",
            "username": "admin",
            "role": "ADMIN",
            "exp": int((datetime.now(timezone.utc) + timedelta(hours=24)).timestamp()),
            "iat": int(datetime.now(timezone.utc).timestamp()),
            "iss": "opensylab"
        }
        token = jwt.encode(payload, secret, algorithm="HS256")
        self.client.headers.update({
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json"
        })
        
        # Verify auth
        with self.client.get("/users/me", catch_response=True) as response:
            if response.status_code == 200:
                response.success()
            else:
                response.failure(f"Failed to authenticate: {response.text}")

    @task(3)
    def complete_lab_workflow(self):
        """Executes a full lifecycle of a lab test from registration to result entry."""
        patient_id_str = f"MRN-{fake.random_int(min=10000, max=99999)}-{uuid.uuid4().hex[:4]}"
        
        # 1. Create Patient
        patient_data = {
            "patient_id": patient_id_str,
            "first_name": fake.first_name(),
            "last_name": fake.last_name(),
            "date_of_birth": fake.date_of_birth(minimum_age=1, maximum_age=90).isoformat(),
            "sex": random.choice(["M", "F", "O"]),
            "contact_number": fake.phone_number()[:15]
        }
        
        with self.client.post("/patients", json=patient_data, catch_response=True) as response:
            if response.status_code not in [200, 201]:
                response.failure(f"Create patient failed: {response.status_code} {response.text}")
                return
            # We don't get the DB ID back from standard OpenSylab API sometimes, 
            # so we'll just query it or use the patient_id if the API supports it.
            # We assume the API uses DB ID for references.
            
        # For simplicity in this stress test against the specific schema, 
        # let's fetch the patient ID we just created
        db_patient_id = self._get_patient_db_id(patient_id_str)
        if not db_patient_id:
            return
            
        # 2. Create Visit
        visit_id_str = f"VIS-{uuid.uuid4().hex[:8].upper()}"
        visit_data = {
            "visit_id": visit_id_str,
            "patient_id": str(db_patient_id),
            "visit_type": random.choice(["OUTPATIENT", "INPATIENT", "EMERGENCY"]),
            "priority": random.choice(["ROUTINE", "URGENT"])
        }
        
        with self.client.post("/visits", json=visit_data, catch_response=True) as response:
            if response.status_code not in [200, 201]:
                response.failure(f"Create visit failed: {response.status_code} {response.text}")
                return
                
        # 3. Create Sample
        sample_id_str = f"SMP-{uuid.uuid4().hex[:8].upper()}"
        sample_data = {
            "sample_id": sample_id_str,
            "patient_id": str(db_patient_id),
            "specimen_type": random.choice(["BLOOD", "URINE", "SWAB", "TISSUE"]),
            "collection_date": int(time.time()),
            "status": "COLLECTED"
        }
        
        with self.client.post("/samples", json=sample_data, catch_response=True) as response:
            if response.status_code not in [200, 201]:
                response.failure(f"Create sample failed: {response.status_code} {response.text}")
                return
                
        db_sample_id = self._get_sample_db_id(sample_id_str)
        if not db_sample_id:
            return
            
        # 4. Create Order
        order_id_str = f"ORD-{uuid.uuid4().hex[:8].upper()}"
        test_profiles = ["CBC", "LIPID", "METABOLIC", "URINE"]
        selected_tests = [{"test_code": code} for code in random.sample(test_profiles, k=random.randint(1, 2))]
        
        order_data = {
            "order_id": order_id_str,
            "sample_id": sample_id_str,
            "patient_id": str(db_patient_id),
            "test_type": "MIXED_PANEL",
            "priority": "ROUTINE",
            "requested_by": f"Dr. {fake.last_name()}",
            "tests": selected_tests
        }
        
        with self.client.post("/orders", json=order_data, catch_response=True) as response:
            if response.status_code not in [200, 201]:
                response.failure(f"Create order failed: {response.status_code} {response.text}")
                return
                
        db_order_id = self._get_order_db_id(order_id_str)
        if not db_order_id:
            return
            
        # 5. Enter Results
        # Simulate think time before entering results
        time.sleep(random.uniform(0.5, 2.0))
        
        for t in selected_tests:
            result_id_str = f"RES-{uuid.uuid4().hex[:8].upper()}"
            result_data = {
                "result_id": result_id_str,
                "order_id": str(db_order_id),
                "test_code": t["test_code"],
                "test_parameter": "AUTO",
                "value": str(round(random.uniform(1.0, 100.0), 2)),
                "unit": "unit",
                "status": "VALIDATED"
            }
            
            with self.client.post("/results", json=result_data, catch_response=True) as response:
                if response.status_code not in [200, 201]:
                    response.failure(f"Result entry failed: {response.status_code} {response.text}")
                else:
                    response.success()

    @task(1)
    def view_dashboard(self):
        """Simulate loading the dashboard"""
        with self.client.get("/stats", catch_response=True) as response:
            if response.status_code == 200:
                response.success()
            else:
                response.failure(f"Dashboard failed: {response.status_code}")
                
    def _get_patient_db_id(self, patient_id_str):
        # We query the list API with a search to find our newly created patient
        response = self.client.get(f"/patients?search={patient_id_str}")
        if response.status_code == 200:
            data = response.json()
            if data and "data" in data and len(data["data"]) > 0:
                return data["data"][0].get("id")
        return None

    def _get_sample_db_id(self, sample_id_str):
        response = self.client.get(f"/samples?search={sample_id_str}")
        if response.status_code == 200:
            data = response.json()
            if data and "data" in data and len(data["data"]) > 0:
                return data["data"][0].get("id")
        return None
        
    def _get_order_db_id(self, order_id_str):
        response = self.client.get(f"/orders?search={order_id_str}")
        if response.status_code == 200:
            data = response.json()
            if data and "data" in data and len(data["data"]) > 0:
                return data["data"][0].get("id")
        return None
