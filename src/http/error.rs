use application::ApplicationError;
use axum::{
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::Serialize;
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Clone, Debug, Serialize, ToSchema)]
pub struct ErrorDescription {
    pub code: &'static str,
    pub message: &'static str,
}
#[derive(Serialize, ToSchema)]
pub struct ErrorOutput {
    pub error: ErrorDescription,
    pub request_id: Uuid,
}

#[derive(Debug)]
pub struct ApiError {
    pub status: StatusCode,
    pub description: ErrorDescription,
    retry_after_seconds: Option<u64>,
}
impl ApiError {
    pub fn new(status: StatusCode, code: &'static str, message: &'static str) -> Self {
        Self {
            status,
            description: ErrorDescription { code, message },
            retry_after_seconds: None,
        }
    }
    fn integration_unavailable() -> Self {
        Self::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "integration_unavailable",
            "The integration is temporarily unavailable.",
        )
    }
    pub fn invalid_input() -> Self {
        Self::new(
            StatusCode::BAD_REQUEST,
            "invalid_input",
            "The request is invalid.",
        )
    }
}
impl From<ApplicationError> for ApiError {
    fn from(error: ApplicationError) -> Self {
        match error {
            ApplicationError::InvalidInput(message) => {
                Self::new(StatusCode::BAD_REQUEST, "invalid_input", message)
            }
            ApplicationError::Unauthenticated => Self::new(
                StatusCode::UNAUTHORIZED,
                "unauthenticated",
                "Authentication is required.",
            ),
            ApplicationError::Forbidden => Self::new(
                StatusCode::FORBIDDEN,
                "forbidden",
                "This action is not allowed.",
            ),
            ApplicationError::NotFound => Self::new(
                StatusCode::NOT_FOUND,
                "not_found",
                "The resource was not found.",
            ),
            ApplicationError::Conflict => Self::new(
                StatusCode::CONFLICT,
                "conflict",
                "The operation conflicts with the current state.",
            ),
            ApplicationError::RateLimited => Self::new(
                StatusCode::TOO_MANY_REQUESTS,
                "rate_limited",
                "Too many attempts. Try again later.",
            ),
            ApplicationError::ApiRateLimited {
                retry_after_seconds,
            } => {
                let mut result = Self::new(
                    StatusCode::TOO_MANY_REQUESTS,
                    "api_rate_limited",
                    "The API client's minute allowance is exhausted.",
                );
                result.retry_after_seconds = Some(retry_after_seconds);
                result
            }
            ApplicationError::ApiQuotaExceeded {
                retry_after_seconds,
            } => {
                let mut result = Self::new(
                    StatusCode::TOO_MANY_REQUESTS,
                    "api_quota_exceeded",
                    "The API client's monthly allowance is exhausted.",
                );
                result.retry_after_seconds = Some(retry_after_seconds);
                result
            }
            error @ ApplicationError::ExternalUnavailable(_) => {
                log_failure("provider_unavailable", &error);
                Self::new(
                    StatusCode::SERVICE_UNAVAILABLE,
                    "provider_unavailable",
                    "The identity provider is temporarily unavailable. Start a new login flow.",
                )
            }
            error @ ApplicationError::IntegrationUnavailable(_) => {
                log_failure("integration_unavailable", &error);
                Self::integration_unavailable()
            }
            // A disabled integration is a deployment choice, not a failure, so
            // it is not logged. Clients receive the same response.
            ApplicationError::IntegrationDisabled => Self::integration_unavailable(),
            ApplicationError::HumanVerificationFailed => Self::new(
                StatusCode::FORBIDDEN,
                "human_verification_failed",
                "Human verification failed. Complete a new challenge and try again.",
            ),
            error @ ApplicationError::HumanVerificationUnavailable(_) => {
                log_failure("human_verification_unavailable", &error);
                Self::new(
                    StatusCode::SERVICE_UNAVAILABLE,
                    "human_verification_unavailable",
                    "Human verification is temporarily unavailable.",
                )
            }
            ApplicationError::FileTooLarge => Self::new(
                StatusCode::PAYLOAD_TOO_LARGE,
                "file_too_large",
                "The file exceeds the upload limit.",
            ),
            ApplicationError::FileQuotaExceeded => Self::new(
                StatusCode::CONFLICT,
                "file_quota_exceeded",
                "The organization file quota is exhausted.",
            ),
            ApplicationError::TransferTimeout => Self::new(
                StatusCode::REQUEST_TIMEOUT,
                "transfer_timeout",
                "The file transfer timed out.",
            ),
            error @ (ApplicationError::Storage(_) | ApplicationError::Job(_)) => {
                log_failure("storage_unavailable", &error);
                Self::new(
                    StatusCode::SERVICE_UNAVAILABLE,
                    "unavailable",
                    "The service is temporarily unavailable.",
                )
            }
            error @ ApplicationError::Internal(_) => {
                log_failure("internal_error", &error);
                Self::new(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "internal_error",
                    "The operation failed.",
                )
            }
        }
    }
}
/// Logs a server-side failure once, with only its safe cause classification.
fn log_failure(error_code: &'static str, error: &ApplicationError) {
    tracing::error!(error_code, cause = %error.cause(), "request failed");
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let mut response = self.status.into_response();
        response.extensions_mut().insert(self.description);
        if self.status == StatusCode::UNAUTHORIZED {
            response.headers_mut().insert(
                axum::http::header::WWW_AUTHENTICATE,
                axum::http::HeaderValue::from_static("Bearer realm=\"api\""),
            );
        }
        if let Some(seconds) = self.retry_after_seconds {
            response.headers_mut().insert(
                axum::http::header::RETRY_AFTER,
                axum::http::HeaderValue::from_str(&seconds.to_string()).expect("integer header"),
            );
        }
        response
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};

    #[derive(Clone, Default)]
    struct CapturedLogs(Arc<Mutex<Vec<u8>>>);
    impl std::io::Write for CapturedLogs {
        fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
            self.0.lock().unwrap().extend_from_slice(bytes);
            Ok(bytes.len())
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }

    fn logged(error: ApplicationError) -> (ApiError, String) {
        let logs = CapturedLogs::default();
        let writer = logs.clone();
        let subscriber = tracing_subscriber::fmt()
            .json()
            .with_writer(move || writer.clone())
            .finish();
        let response = tracing::subscriber::with_default(subscriber, || ApiError::from(error));
        let output = String::from_utf8(logs.0.lock().unwrap().clone()).unwrap();
        (response, output)
    }

    #[test]
    fn failures_log_the_cause_category_without_its_message() {
        let presigned = "https://storage.example.test/o?X-Amz-Signature=secret-signature";
        let (response, logs) = logged(ApplicationError::integration_unavailable(anyhow::anyhow!(
            "request to {presigned} failed"
        )));
        assert_eq!(response.description.code, "integration_unavailable");
        assert!(logs.contains("\"error_code\":\"integration_unavailable\""));
        assert!(logs.contains("\"cause\":\"unclassified\""));
        assert!(!logs.contains("secret-signature"));

        let parse = serde_json::from_str::<serde_json::Value>("{\"password\": hunter2")
            .expect_err("invalid JSON");
        let (response, logs) = logged(ApplicationError::internal(
            anyhow::Error::new(parse).context("password=hunter2"),
        ));
        assert_eq!(response.description.code, "internal_error");
        assert!(logs.contains("\"cause\":\"json_syntax\""));
        assert!(!logs.contains("hunter2"));

        let (response, logs) = logged(ApplicationError::IntegrationDisabled);
        assert_eq!(response.status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(response.description.code, "integration_unavailable");
        assert!(logs.is_empty());
    }
}
