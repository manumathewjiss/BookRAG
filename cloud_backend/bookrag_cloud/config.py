from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    database_url: str = ""
    supabase_url: str = ""
    supabase_service_role_key: str = ""
    supabase_storage_bucket: str = "bookrag-pdfs"
    voyage_api_key: str = ""
    openai_api_key: str = ""
    allowed_origins: str = "http://localhost:3000"
    max_pdf_bytes: int = 25 * 1024 * 1024
    max_pdf_pages: int = 2000
    max_passages: int = 3000
    daily_upload_limit: int = 5
    daily_question_limit: int = 50
    questions_per_minute_limit: int = 10
    daily_estimated_usd_limit: float = 5.0
    question_reserve_usd: float = 0.05
    worker_poll_seconds: float = 2.0
    # An explicitly approved, already-indexed PDF. Empty disables the guest sample.
    guest_sample_document_id: str = ""
    guest_sample_sha256: str = ""
    # Optional second shared demo. It remains excerpt-only unless explicitly allowlisted.
    guest_second_sample_document_id: str = "f30fe6f8-ee85-44d8-b50f-f9c842d78c9f"
    guest_second_sample_sha256: str = "d90b9ab35534421205cf396e1262fcc8ce3a1a2467233e1c89ab7e9cddc9ae4f"
    # Explicitly set this before exposing a sample to public guest traffic.
    guest_sample_daily_usd_limit: float = 0.0

    def origins(self) -> list[str]:
        return [x.strip() for x in self.allowed_origins.split(",") if x.strip()]


@lru_cache
def settings() -> Settings:
    return Settings()
