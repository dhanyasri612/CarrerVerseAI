import os
os.environ.setdefault("DATABASE_URL", "sqlite:////tmp/test_careerverse.db")

import uuid
import pytest
from app.database.database import Base
from app.database.session import engine, SessionLocal
from app.models.user import User


@pytest.fixture(scope="session", autouse=True)
def init_test_database():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        user = db.query(User).first()
        if not user:
            user = User(
                email="candidate_test@example.com",
                name="Candidate Test",
                hashed_password="hash",
                role_id=1,
            )
            db.add(user)
            db.commit()

        other = db.query(User).filter(User.email == "other_candidate@example.com").first()
        if not other:
            other = User(
                email="other_candidate@example.com",
                name="Other Candidate",
                hashed_password="hash",
                role_id=1,
            )
            db.add(other)
            db.commit()
    finally:
        db.close()


@pytest.fixture
def db():
    Base.metadata.create_all(bind=engine)
    session = SessionLocal()
    try:
        yield session
    finally:
        session.rollback()
        session.close()


@pytest.fixture
def candidate(db):
    user = db.query(User).first()
    if not user:
        user = User(
            email=f"candidate_{uuid.uuid4().hex[:8]}@example.com",
            name="Candidate Test",
            hashed_password="hash",
            role_id=1,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    return user
