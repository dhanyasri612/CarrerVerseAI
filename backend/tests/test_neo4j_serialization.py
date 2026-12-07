import os

os.environ.setdefault("DATABASE_URL", "sqlite:///./ai_foundation_test.db")

import json
from types import SimpleNamespace
from fastapi.testclient import TestClient
from neo4j.time import Date, DateTime, Duration, Time

from app.ai.knowledge_graph.neo4j_client import Neo4jClient, _normalize_neo4j_value
from app.core.dependencies import get_current_user
from app.database.session import get_db
from app.main import app


def test_normalize_neo4j_value_converts_temporal_types_recursively():
    payload = {
        "last_synced_at": DateTime(2026, 12, 1, 11, 15, 30, 0),
        "issue_date": Date(2026, 12, 1),
        "start_time": Time(9, 30, 0, 0),
        "duration": Duration(seconds=45),
        "nested": [
            {"updated_at": DateTime(2026, 12, 1, 12, 0, 0, 0)},
            ("keep", Date(2026, 1, 2)),
        ],
        "plain": "Python",
        "count": 3,
    }

    normalized = _normalize_neo4j_value(payload)
    serialized = json.dumps(normalized)
    decoded = json.loads(serialized)

    assert isinstance(decoded["last_synced_at"], str)
    assert decoded["issue_date"] == "2026-12-01"
    assert isinstance(decoded["start_time"], str)
    assert decoded["duration"] == "PT45S"
    assert isinstance(decoded["nested"][0]["updated_at"], str)
    assert decoded["nested"][1] == ["keep", "2026-01-02"]
    assert decoded["plain"] == "Python"
    assert decoded["count"] == 3


def test_neo4j_client_execute_query_and_write_normalize_records(monkeypatch):
    class _FakeRecord:
        def __init__(self, data):
            self._data = data

        def data(self):
            return self._data

    class _FakeSession:
        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def run(self, query, params):
            return [_FakeRecord({"c": {"last_synced_at": DateTime(2026, 12, 1, 10, 0, 0, 0)}})]

        def execute_write(self, fn):
            return fn(self)

    class _FakeDriver:
        def session(self, database=None):
            return _FakeSession()

    client = Neo4jClient(uri="bolt://localhost:7687", username="neo4j", password="pw")
    client._available = True
    client._driver = _FakeDriver()

    q_res = client.execute_query("RETURN 1")
    w_res = client.execute_write("RETURN 1")

    assert isinstance(q_res[0]["c"]["last_synced_at"], str)
    assert isinstance(w_res[0]["c"]["last_synced_at"], str)


def test_knowledge_graph_endpoint_serializes_neo4j_datetime(monkeypatch):
    from app.routers import candidate_intelligence

    fake_dt = DateTime(2026, 12, 1, 11, 14, 52, 0)

    def _fake_is_available():
        return True

    def _fake_execute_query(query, parameters=None, database=None):
        if "total_nodes" in query:
            return [{"total_nodes": 2, "total_relationships": 1}]
        return [
            {
                "c_id": "4:cand:1",
                "c_labels": ["Candidate"],
                "c_props": {
                    "candidate_id": 1,
                    "name": "Test Candidate",
                    "last_synced_at": fake_dt,
                },
                "n1_id": "4:skill:1",
                "n1_labels": ["Skill"],
                "n1_props": {
                    "name": "Python",
                    "category": "Programming Languages",
                    "updated_at": fake_dt,
                },
                "r1_type": "HAS_SKILL",
                "r1_props": {
                    "confidence_score": 0.9,
                    "synced_at": fake_dt,
                },
                "n2_id": None,
                "n2_labels": None,
                "n2_props": None,
                "r2_type": None,
                "r2_props": None,
            }
        ]

    monkeypatch.setattr(candidate_intelligence.neo4j_client, "is_available", _fake_is_available)
    monkeypatch.setattr(candidate_intelligence.neo4j_client, "execute_query", _fake_execute_query)
    monkeypatch.setattr(
        candidate_intelligence,
        "get_skill_intelligence",
        lambda db, user_id, target_role=None, refresh=False: {
            "skills": [],
            "available_sources": [],
            "unavailable_sources": [],
        },
    )

    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(
        id=1,
        full_name="Test Candidate",
        email="test@example.com",
    )
    app.dependency_overrides[get_db] = lambda: None

    try:
        test_client = TestClient(app)
        response = test_client.get("/candidate-intelligence/knowledge-graph")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    body = response.json()
    assert body["source"] == "neo4j"
    cand_node = next(n for n in body["nodes"] if n["type"] == "Candidate")
    assert isinstance(cand_node["properties"]["last_synced_at"], str)
    assert body["edges"][0]["properties"]["synced_at"] == fake_dt.iso_format()
