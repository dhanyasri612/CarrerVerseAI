import os

os.environ.setdefault("DATABASE_URL", "sqlite:///./ai_foundation_test.db")

from app.database.database import Base, engine
from app.database.session import SessionLocal
from app.models.role import Role
from app.models.user import User
from app.services.career_intelligence_pdf import render_career_report_pdf
from app.services.career_intelligence_service import (
    generate_career_intelligence_report,
    serialize_report_detail,
)
from app.utils.security import hash_password


def test_generate_report_populates_all_15_sections_and_pdf():
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        role = db.query(Role).filter(Role.name == "CANDIDATE").first()
        if not role:
            role = Role(name="CANDIDATE")
            db.add(role)
            db.commit()
            db.refresh(role)

        user = db.query(User).filter(User.email == "ci_15sec_test@careerverse.ai").first()
        if not user:
            user = User(
                name="Test Candidate",
                email="ci_15sec_test@careerverse.ai",
                hashed_password=hash_password("Pass123!"),
                role_id=role.id,
                is_active=True,
            )
            db.add(user)
            db.commit()
            db.refresh(user)

        row = generate_career_intelligence_report(
            db=db,
            user=user,
            target_role="Backend Developer",
            language="en",
            analysis_focus="comprehensive",
        )
        detail = serialize_report_detail(row)
        rep = detail["report"]

        required_keys = [
            "executive_summary",
            "candidate_profile_analysis",
            "technical_skill_assessment",
            "dsa_analysis",
            "github_project_analysis",
            "interview_assessment",
            "knowledge_graph_insights",
            "role_suitability",
            "skill_gaps",
            "readiness_assessment",
            "learning_roadmap",
            "project_recommendations",
            "swot_analysis",
            "plan_30_60_90",
            "final_recommendations",
            "key_insights",
        ]
        for key in required_keys:
            assert key in rep, f"Missing section {key}"

        assert len(rep["role_suitability"]) > 0
        assert "evidence_coverage_pct" in rep["role_suitability"][0]
        assert len(rep["skill_gaps"]) > 0
        assert len(rep["project_recommendations"]) > 0
        assert len(rep["final_recommendations"]["immediate_next_actions"]) > 0

        pdf_bytes = render_career_report_pdf(detail)
        assert pdf_bytes.startswith(b"%PDF")
        assert len(pdf_bytes) > 1500
