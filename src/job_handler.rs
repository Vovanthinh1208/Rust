use crate::bootstrap::Application;
use application::JobKind;
use jobs::{Claim, HandlerFailure};

/// Failure for a job kind that no feature handles. A retry cannot succeed.
pub const UNKNOWN_JOB_KIND: HandlerFailure = HandlerFailure {
    code: "unknown_job_kind",
    retryable: false,
};

pub async fn execute(app: &Application, claim: &Claim) -> Result<(), HandlerFailure> {
    let Some(kind) = JobKind::from_wire(&claim.kind) else {
        return Err(UNKNOWN_JOB_KIND);
    };
    // An exhaustive match: a new job kind does not compile without a handler.
    match kind {
        JobKind::AuthenticationMail => app.identity.execute_job(claim, &app.mailer).await,
        JobKind::FileDeleteOriginal | JobKind::FileSynchronizeSearch => {
            app.files.execute_job(claim).await
        }
        JobKind::PostSearch => app.posts.execute_job(claim).await,
        JobKind::ProfileSearch => app.profiles.execute_job(claim).await,
        JobKind::FcmDelivery => app.notifications.execute_job(claim).await,
    }
}
