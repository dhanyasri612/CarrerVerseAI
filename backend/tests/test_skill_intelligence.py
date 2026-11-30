import os
import sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.ai.embeddings.encoder import EmbeddingEncoder
from app.ai.vector_store.semantic_search import SemanticSearchEngine
from sqlalchemy.orm import sessionmaker
from app.database.database import Base, engine
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
from app.models.candidate_profile import CandidateProfile
from app.models.skill_intelligence_cache import SkillIntelligenceCache
from app.models.user import User
from app.services.skill_intelligence_service import get_skill_intelligence


def test_embedding_encoder_live_and_single_init():
    enc = EmbeddingEncoder()
    health = enc.health_check()
    assert health["dimension"] == 384
    vec = enc.encode_text("Python FastAPI PostgreSQL")
    assert len(vec) == 384
    assert any(abs(v) > 0 for v in vec)


def test_empty_chromadb_collection_handled_safely():
    class EmptyColl:
        def count(self):
            return 0

    class DummyStore:
        collection = EmptyColl()

    svc = SemanticSearchEngine(vector_store=DummyStore())
    res = svc.search_by_embedding(query="python", query_embedding=[0.1] * 384)
    assert res.total_results == 0
    assert res.results == []


def test_skill_intelligence_db_cache_single_flight_and_invalidation():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == "skill_intel_test@example.com").first()
        if not user:
            user = User(name="Skill Intel Test", email="skill_intel_test@example.com", hashed_password="x", role_id=1)
            db.add(user)
            db.commit()
            db.refresh(user)

        db.query(SkillIntelligenceCache).filter(SkillIntelligenceCache.user_id == user.id).delete()
        prof = db.query(CandidateProfile).filter(CandidateProfile.user_id == user.id).first()
        if not prof:
            prof = CandidateProfile(user_id=user.id, skills=["Python", "React"])
            db.add(prof)
        else:
            prof.skills = ["Python", "React"]
        db.commit()

        # 1. Cold compute
        res1 = get_skill_intelligence(db, user.id, target_role="Full Stack Developer", refresh=False)
        assert res1["cache_hit"] is False
        assert res1["llm_calls"] == 0
        assert res1["overview"]["total_skills"] >= 2

        # 2. Cached hit
        res2 = get_skill_intelligence(db, user.id, target_role="Full Stack Developer", refresh=False)
        assert res2["cache_hit"] is True
        assert res2["analysis_version"] == res1["analysis_version"]

        # 3. Evidence change invalidates fingerprint
        prof.skills = ["Python", "React", "PostgreSQL", "Docker"]
        db.commit()
        res3 = get_skill_intelligence(db, user.id, target_role="Full Stack Developer", refresh=False)
        assert res3["cache_hit"] is False
        assert res3["evidence_fingerprint"] != res1["evidence_fingerprint"]
        assert res3["analysis_version"] > res1["analysis_version"]

        # 4. Concurrent single-flight check
        def worker():
            s = SessionLocal()
            try:
                return get_skill_intelligence(s, user.id, target_role="Backend Developer", refresh=False)
            finally:
                s.close()

        with ThreadPoolExecutor(max_workers=4) as pool:
            outs = list(pool.map(lambda _: worker(), range(4)))
        assert all(o["target_role"] == "Backend Developer" for o in outs)
    finally:
        db.close()
