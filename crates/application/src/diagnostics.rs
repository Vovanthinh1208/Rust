//! Safe error summaries for logs.
//!
//! Driver and client error messages can contain URLs, presigned signatures,
//! query values, or credentials. Do not log the `Display` or `Debug` text of a
//! cause. Log an [`ErrorCause`]: it records only allowlisted fields.

use crate::ApplicationError;
use sea_orm::{ConnAcquireErr, DbErr, RuntimeErr, sqlx};
use std::{error::Error, fmt, io};

/// A failure whose whole message is a static, log-safe category.
///
/// Use it as a cause when no library error exists, for example after an
/// unexpected HTTP status or an exhausted retry loop.
#[derive(Clone, Copy, Debug, PartialEq, Eq, thiserror::Error)]
#[error("{kind}")]
pub struct Fault {
    pub kind: &'static str,
    pub http_status: Option<u16>,
}

impl Fault {
    pub const fn new(kind: &'static str) -> Self {
        Self {
            kind,
            http_status: None,
        }
    }

    pub fn with_status(kind: &'static str, status: reqwest::StatusCode) -> Self {
        Self {
            kind,
            http_status: Some(status.as_u16()),
        }
    }
}

/// The safe classification of the first recognized error in a source chain.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ErrorCause {
    pub kind: &'static str,
    /// The PostgreSQL SQLSTATE code.
    pub sqlstate: Option<String>,
    /// The PostgreSQL constraint name. It is a schema identifier, not row data.
    pub constraint: Option<String>,
    pub http_status: Option<u16>,
    pub io_kind: Option<io::ErrorKind>,
}

impl ErrorCause {
    /// Walks the source chain of `error` and classifies the first known type.
    pub fn of(error: &(dyn Error + 'static)) -> Self {
        let mut current = Some(error);
        while let Some(error) = current {
            if let Some(cause) = classify(error) {
                return cause;
            }
            current = error.source();
        }
        Self::kind("unclassified")
    }

    fn kind(kind: &'static str) -> Self {
        Self {
            kind,
            sqlstate: None,
            constraint: None,
            http_status: None,
            io_kind: None,
        }
    }
}

impl fmt::Display for ErrorCause {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(self.kind)?;
        if let Some(sqlstate) = &self.sqlstate {
            write!(formatter, " sqlstate={sqlstate}")?;
        }
        if let Some(constraint) = &self.constraint {
            write!(formatter, " constraint={constraint}")?;
        }
        if let Some(status) = self.http_status {
            write!(formatter, " http_status={status}")?;
        }
        if let Some(kind) = self.io_kind {
            write!(formatter, " io_kind={kind:?}")?;
        }
        Ok(())
    }
}

impl ApplicationError {
    /// Returns the safe classification of this error's cause.
    pub fn cause(&self) -> ErrorCause {
        ErrorCause::of(self)
    }
}

/// Converts a failed job step into a job outcome and logs its safe cause once.
///
/// The job runtime records only the outcome code. This function is the job
/// boundary for the cause, so callers must not log the same error again.
pub fn job_failure<E: Error + 'static>(
    code: &'static str,
    retryable: bool,
) -> impl FnOnce(E) -> jobs::HandlerFailure {
    move |error| {
        tracing::warn!(error_code = code, retryable, cause = %ErrorCause::of(&error), "job step failed");
        jobs::HandlerFailure { code, retryable }
    }
}

fn classify(error: &(dyn Error + 'static)) -> Option<ErrorCause> {
    if let Some(fault) = error.downcast_ref::<Fault>() {
        return Some(ErrorCause {
            http_status: fault.http_status,
            ..ErrorCause::kind(fault.kind)
        });
    }
    if let Some(error) = error.downcast_ref::<DbErr>() {
        return Some(classify_database(error));
    }
    if let Some(error) = error.downcast_ref::<jobs::JobError>() {
        return match error {
            // The chain continues to the database error.
            jobs::JobError::Storage(_) => None,
            jobs::JobError::LeaseLost => Some(ErrorCause::kind("job_lease_lost")),
            jobs::JobError::Invalid => Some(ErrorCause::kind("job_invalid")),
        };
    }
    if let Some(error) = error.downcast_ref::<reqwest::Error>() {
        return Some(classify_http(error));
    }
    if let Some(error) = error.downcast_ref::<serde_json::Error>() {
        return Some(ErrorCause::kind(match error.classify() {
            serde_json::error::Category::Io => "json_io",
            serde_json::error::Category::Syntax => "json_syntax",
            serde_json::error::Category::Data => "json_data",
            serde_json::error::Category::Eof => "json_eof",
        }));
    }
    if let Some(error) = error.downcast_ref::<io::Error>() {
        return Some(ErrorCause {
            io_kind: Some(error.kind()),
            ..ErrorCause::kind("io")
        });
    }
    if error.is::<tokio::time::error::Elapsed>() {
        return Some(ErrorCause::kind("timeout"));
    }
    None
}

fn classify_database(error: &DbErr) -> ErrorCause {
    match error {
        DbErr::ConnectionAcquire(ConnAcquireErr::Timeout) => {
            ErrorCause::kind("database_pool_timeout")
        }
        DbErr::ConnectionAcquire(ConnAcquireErr::ConnectionClosed) => {
            ErrorCause::kind("database_connection_closed")
        }
        DbErr::Conn(error) => classify_runtime(error, "database_connection"),
        DbErr::Exec(error) => classify_runtime(error, "database_execution"),
        DbErr::Query(error) => classify_runtime(error, "database_query"),
        DbErr::RecordNotFound(_) | DbErr::RecordNotInserted | DbErr::RecordNotUpdated => {
            ErrorCause::kind("database_record_missing")
        }
        DbErr::Type(_) | DbErr::Json(_) | DbErr::TryIntoErr { .. } => {
            ErrorCause::kind("database_decode")
        }
        _ => ErrorCause::kind("database_other"),
    }
}

fn classify_runtime(error: &RuntimeErr, kind: &'static str) -> ErrorCause {
    let RuntimeErr::SqlxError(error) = error else {
        return ErrorCause::kind(kind);
    };
    match error.as_ref() {
        sqlx::Error::Database(error) => ErrorCause {
            sqlstate: error.code().map(|code| code.into_owned()),
            constraint: error.constraint().map(str::to_owned),
            ..ErrorCause::kind(kind)
        },
        sqlx::Error::PoolTimedOut => ErrorCause::kind("database_pool_timeout"),
        sqlx::Error::PoolClosed => ErrorCause::kind("database_pool_closed"),
        sqlx::Error::Io(error) => ErrorCause {
            io_kind: Some(error.kind()),
            ..ErrorCause::kind("database_io")
        },
        sqlx::Error::Tls(_) => ErrorCause::kind("database_tls"),
        sqlx::Error::RowNotFound => ErrorCause::kind("database_record_missing"),
        sqlx::Error::ColumnDecode { .. } | sqlx::Error::Decode(_) => {
            ErrorCause::kind("database_decode")
        }
        _ => ErrorCause::kind(kind),
    }
}

// The reqwest error text contains the request URL, which can be a presigned URL.
fn classify_http(error: &reqwest::Error) -> ErrorCause {
    if let Some(status) = error.status() {
        return ErrorCause {
            http_status: Some(status.as_u16()),
            ..ErrorCause::kind("http_status")
        };
    }
    ErrorCause::kind(if error.is_timeout() {
        "http_timeout"
    } else if error.is_connect() {
        "http_connect"
    } else if error.is_decode() {
        "http_decode"
    } else if error.is_body() {
        "http_body"
    } else if error.is_request() {
        "http_request"
    } else {
        "http_other"
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const SECRET: &str = "X-Amz-Signature=secret-signature";

    #[test]
    fn database_errors_record_only_variant_names() {
        let error = ApplicationError::Storage(DbErr::RecordNotFound(SECRET.into()));
        let cause = error.cause();
        assert_eq!(cause.kind, "database_record_missing");
        assert!(!cause.to_string().contains("secret"));
    }

    #[test]
    fn internal_causes_are_classified_through_the_chain() {
        let parse = serde_json::from_str::<serde_json::Value>("{\"token\": secret-value")
            .expect_err("invalid JSON");
        let error = ApplicationError::internal(anyhow::Error::new(parse).context(SECRET));
        let cause = error.cause();
        assert_eq!(cause.kind, "json_syntax");
        assert!(!cause.to_string().contains("secret"));
    }

    #[test]
    fn unknown_causes_do_not_expose_their_message() {
        let error = ApplicationError::integration_unavailable(anyhow::anyhow!(SECRET));
        assert_eq!(error.cause().to_string(), "unclassified");
    }

    #[test]
    fn faults_record_their_category_and_status() {
        let error = ApplicationError::integration_unavailable(Fault::with_status(
            "search_unexpected_status",
            reqwest::StatusCode::BAD_GATEWAY,
        ));
        assert_eq!(
            error.cause().to_string(),
            "search_unexpected_status http_status=502"
        );
    }

    #[test]
    fn io_causes_record_the_error_kind() {
        let error = ApplicationError::internal(io::Error::new(io::ErrorKind::TimedOut, SECRET));
        assert_eq!(error.cause().to_string(), "io io_kind=TimedOut");
    }
}
