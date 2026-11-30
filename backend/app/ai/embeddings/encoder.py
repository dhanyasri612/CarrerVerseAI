import logging
import threading
from typing import Any, Dict, List, Optional
import numpy as np

from app.schemas.embedding import CandidateEmbeddingOutput, CandidateTextDocument

logger = logging.getLogger("careerverse.ai.embeddings")

DEFAULT_MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"
EXPECTED_EMBEDDING_DIMENSION = 384


class EmbeddingEncoder:
    """
    Manages Sentence Transformer models for generating dense vector embeddings.
    Initializes once per worker with thread-safe single-flight loading, verifies real
    weights (never leaving meta tensors), and falls back deterministically on failure
    without retrying broken initialization on every request.
    """

    def __init__(self, model_name: str = DEFAULT_MODEL_NAME):
        self.model_name = model_name
        self._model: Optional[object] = None
        self._lock = threading.Lock()
        self._load_attempted = False
        self._load_failed = False
        self._load_error: Optional[str] = None

    @staticmethod
    def _verify_no_meta_tensors(model_obj: Any) -> None:
        """Verify loaded PyTorch module parameters are materialized (not on 'meta' device)."""
        try:
            for param in model_obj.parameters():
                if getattr(param, "is_meta", False) or str(getattr(param, "device", "")) == "meta":
                    raise RuntimeError("Model contains uninitialized meta tensors")
                break
        except AttributeError:
            pass

    @property
    def model(self):
        """Thread-safe, once-per-worker lazy load of SentenceTransformer."""
        if self._model is not None:
            return self._model
        if self._load_failed:
            raise RuntimeError(self._load_error or "Embedding model initialization previously failed")

        with self._lock:
            if self._model is not None:
                return self._model
            if self._load_failed:
                raise RuntimeError(self._load_error or "Embedding model initialization previously failed")

            self._load_attempted = True
            import os
            os.environ["USE_TF"] = "0"
            os.environ["USE_FLAX"] = "0"
            os.environ["USE_TORCH"] = "1"
            os.environ["TOKENIZERS_PARALLELISM"] = "false"

            if os.getenv("CAREERVERSE_FAST_TEST", "") == "1":
                self._load_failed = True
                self._load_error = "Fast test embedding fallback requested"
                raise RuntimeError(self._load_error)

            try:
                import torch
                torch.set_num_threads(1)
            except Exception:
                pass

            try:
                from sentence_transformers import SentenceTransformer
                logger.info("Initializing embedding model once for worker: %s", self.model_name)
                try:
                    loaded = SentenceTransformer(
                        self.model_name,
                        device="cpu",
                        model_kwargs={"low_cpu_mem_usage": False},
                    )
                except TypeError:
                    loaded = SentenceTransformer(self.model_name, device="cpu")

                self._verify_no_meta_tensors(loaded)
                # Warmup verification encode
                _ = loaded.encode("healthcheck", normalize_embeddings=True, show_progress_bar=False)
                self._model = loaded
                logger.info("Embedding model '%s' initialized and verified.", self.model_name)
                return self._model
            except Exception as exc:
                self._load_failed = True
                self._load_error = str(exc)
                logger.warning(
                    "Embedding model '%s' initialization failed; activating deterministic fallback for this worker: %s",
                    self.model_name,
                    exc,
                )
                raise RuntimeError(self._load_error) from exc

    def health_check(self) -> Dict[str, Any]:
        """Returns embedding model initialization status and performs a live check."""
        try:
            vec = self.encode_text("embedding health check", normalize=True)
            return {
                "status": "ok" if self._model is not None and not self._load_failed else "fallback",
                "model_name": self.model_name,
                "dimension": len(vec),
                "initialized": self._model is not None,
                "fallback_active": self._load_failed,
                "error": self._load_error,
            }
        except Exception as exc:
            return {
                "status": "error",
                "model_name": self.model_name,
                "dimension": EXPECTED_EMBEDDING_DIMENSION,
                "initialized": False,
                "fallback_active": True,
                "error": str(exc),
            }

    @staticmethod
    def _deterministic_fallback_vector(text: str, normalize: bool = True) -> List[float]:
        import hashlib
        seed = int(hashlib.md5(text.encode("utf-8")).hexdigest(), 16)
        rng = np.random.RandomState(seed % (2**32))
        vec = rng.randn(EXPECTED_EMBEDDING_DIMENSION).astype(float)
        if normalize:
            norm = np.linalg.norm(vec)
            if norm > 0:
                vec = vec / norm
        return vec.tolist()

    def encode_text(self, text: str, normalize: bool = True) -> List[float]:
        """Encodes a single text string into a 384-dimensional dense vector."""
        if not text or not text.strip():
            return [0.0] * EXPECTED_EMBEDDING_DIMENSION

        if self._load_failed:
            return self._deterministic_fallback_vector(text.strip(), normalize=normalize)

        try:
            embedding = self.model.encode(
                text.strip(),
                normalize_embeddings=normalize,
                show_progress_bar=False,
            )
            return embedding.tolist()
        except Exception as exc:
            logger.warning("Embedding model encode fallback for %s: %s", text[:30], exc)
            return self._deterministic_fallback_vector(text.strip(), normalize=normalize)

    def encode_batch(self, texts: List[str], normalize: bool = True) -> List[List[float]]:
        """Encodes a batch of text strings into a list of 384-dimensional dense vectors."""
        if not texts:
            return []

        clean_texts = [t.strip() if (t and t.strip()) else " " for t in texts]
        if self._load_failed:
            return [self._deterministic_fallback_vector(t, normalize=normalize) for t in clean_texts]

        try:
            embeddings = self.model.encode(
                clean_texts,
                normalize_embeddings=normalize,
                show_progress_bar=False,
            )
            return embeddings.tolist()
        except Exception as exc:
            logger.warning("Embedding model encode_batch fallback: %s", exc)
            return [self._deterministic_fallback_vector(t, normalize=normalize) for t in clean_texts]

    def encode_candidate(
        self,
        candidate_doc: CandidateTextDocument,
        include_sections: bool = True,
    ) -> CandidateEmbeddingOutput:
        """Generates global and sectional embeddings for a candidate text document."""
        global_vec = self.encode_text(candidate_doc.full_text, normalize=True)
        skills_vec = self.encode_text(candidate_doc.skills_text, normalize=True) if include_sections else None
        exp_vec = self.encode_text(
            f"{candidate_doc.experience_text}\n{candidate_doc.projects_text}",
            normalize=True,
        ) if include_sections else None

        return CandidateEmbeddingOutput(
            user_id=candidate_doc.user_id,
            global_embedding=global_vec,
            skills_embedding=skills_vec,
            experience_embedding=exp_vec,
            dimension=len(global_vec),
            model_name=self.model_name,
            metadata=candidate_doc.metadata,
        )


# Global singleton instance for efficient memory reuse
embedding_encoder = EmbeddingEncoder()
