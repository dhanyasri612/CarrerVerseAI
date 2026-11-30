"""
Dedicated SQLAlchemy model for distributed atomic submission locks.

SECURITY GUARANTEES:
  1. Primary Key constraint on session_id guarantees atomic single-winner lock acquisition.
  2. Owner token prevents an expired worker from releasing a newer worker's lock.
  3. Supports atomic conditional takeover of stale/expired locks.
  4. Fully cross-database compatible (PostgreSQL, SQLite, MySQL).
"""

from datetime import datetime
from sqlalchemy import Column, DateTime, Integer, String
from app.database.database import Base


class SessionSubmissionLock(Base):
    __tablename__ = "session_submission_locks"

    session_id = Column(String(36), primary_key=True, index=True)
    owner_token = Column(String(64), nullable=False)
    generation = Column(Integer, nullable=False, default=1)
    expires_at = Column(DateTime, nullable=False, index=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
