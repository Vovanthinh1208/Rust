#[derive(Debug, thiserror::Error)]
pub enum ApplicationError {
    #[error("invalid input: {0}")]
    InvalidInput(&'static str),
    #[error("authentication required")]
    Unauthenticated,
    #[error("access denied")]
    Forbidden,
    #[error("resource not found")]
    NotFound,
    #[error("conflicting state")]
    Conflict,
    #[error("too many attempts")]
    RateLimited,
    #[error("API client request rate exceeded")]
    ApiRateLimited { retry_after_seconds: u64 },
    #[error("API client monthly quota exceeded")]
    ApiQuotaExceeded { retry_after_seconds: u64 },
    #[error("external service unavailable")]
    ExternalUnavailable(#[source] anyhow::Error),
    /// The integration is not configured in this deployment.
    #[error("integration disabled")]
    IntegrationDisabled,
    #[error("integration unavailable")]
    IntegrationUnavailable(#[source] anyhow::Error),
    #[error("human verification failed")]
    HumanVerificationFailed,
    #[error("human verification unavailable")]
    HumanVerificationUnavailable(#[source] anyhow::Error),
    #[error("file is too large")]
    FileTooLarge,
    #[error("file quota exceeded")]
    FileQuotaExceeded,
    #[error("transfer timed out")]
    TransferTimeout,
    #[error("storage unavailable")]
    Storage(#[from] sea_orm::DbErr),
    #[error("job registration failed")]
    Job(#[from] jobs::JobError),
    #[error("internal operation failed")]
    Internal(#[source] anyhow::Error),
}
pub type ApplicationResult<T> = Result<T, ApplicationError>;

impl ApplicationError {
    pub fn internal(error: impl Into<anyhow::Error>) -> Self {
        Self::Internal(error.into())
    }
    pub fn external_unavailable(error: impl Into<anyhow::Error>) -> Self {
        Self::ExternalUnavailable(error.into())
    }
    pub fn integration_unavailable(error: impl Into<anyhow::Error>) -> Self {
        Self::IntegrationUnavailable(error.into())
    }
    pub fn human_verification_unavailable(error: impl Into<anyhow::Error>) -> Self {
        Self::HumanVerificationUnavailable(error.into())
    }
}
