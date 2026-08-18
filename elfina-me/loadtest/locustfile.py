import json
import random
from locust import HttpUser, task, between

with open("client_ids.json") as f:
    CLIENT_IDS = json.load(f)

class MatchRequestUser(HttpUser):
    wait_time = between(0.05, 0.2)

    @task
    def submit_match_request(self):
        client_id = random.choice(CLIENT_IDS)
        self.client.post("/match-requests", json={"clientId": client_id})