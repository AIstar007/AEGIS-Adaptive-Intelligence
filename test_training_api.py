import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app import app
from training_api import CSV, MODEL


class TrainingTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.headers = {"X-Training-Key": "x" * 36}
        self.enterContext(patch.dict(os.environ, {"TRAINING_ADMIN_KEY": "x" * 36,
                                                 "ADAPTION_API_KEY": "test-only",
                                                 "APPROVED_TRAINING_DATASET_ID": ""}))
        self.factory = self.enterContext(patch("training_api.Adaption"))
        self.sdk = self.factory.return_value.__enter__.return_value

    def test_private_catalog(self):
        url = "/api/training/check"
        self.assertEqual(self.client.get(url).status_code, 403)
        self.factory.assert_not_called()
        self.sdk.autoscientist.list_models.return_value.models = []
        reply = self.client.get(url, headers=self.headers)
        self.assertEqual(reply.status_code, 200)
        self.assertFalse(reply.json()["listed"])
        self.assertNotIn("test-only", reply.text)

    def test_upload_only(self):
        upload = self.sdk.datasets.upload_file
        upload.return_value.dataset_id = "data1"
        upload.return_value.status = "pending"
        reply = self.client.post("/api/training/datasets", headers=self.headers)
        self.assertEqual(reply.json()["dataset_id"], "data1")
        self.assertEqual(upload.call_args.args, (CSV,))
        self.sdk.autoscientist.create.assert_not_called()

    def test_gates_and_repeat(self):
        route = "/api/training/datasets/data1/train"
        body = {"confirm": "START ONE PAID RUN"}
        def launch():
            return self.client.post(route, headers=self.headers, json=body)
        self.assertEqual(launch().status_code, 403)
        os.environ["APPROVED_TRAINING_DATASET_ID"] = "data1"
        self.assertEqual(self.client.post(route, headers=self.headers, json={}).status_code, 422)
        dataset = self.sdk.datasets.get_status.return_value
        dataset.status = "running"
        self.assertEqual(launch().status_code, 409)
        dataset.status, dataset.row_count = "succeeded", 3600
        jobs = self.sdk.autoscientist
        jobs.create.assert_not_called()
        jobs.list.return_value.runs = []
        jobs.create.return_value.id = "run1"
        jobs.create.return_value.status = "pending"
        self.assertFalse(launch().json()["existing"])
        self.assertEqual(jobs.create.call_args.kwargs["model"], MODEL)
        jobs.list.return_value.runs = [jobs.create.return_value]
        self.assertTrue(launch().json()["existing"])
        jobs.create.assert_called_once()
