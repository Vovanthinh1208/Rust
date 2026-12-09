use super::{
    FileService,
    repository::{self, TombstoneCutoffs},
    service::FileJob,
};
use crate::JobKind;
use crate::diagnostics::{Fault, job_failure};
use crate::{ApplicationError, ApplicationResult, database::database_time, files::FileState};
use jobs::{Claim, HandlerFailure, TraceContext};
use sea_orm::TransactionTrait;
use uuid::Uuid;

/// Files handled per table in one bounded maintenance transaction.
const MAINTENANCE_BATCH_SIZE: u64 = 100;

impl FileService {
    #[tracing::instrument(skip_all, fields(job_id = %claim.id, request_id = %claim.request_id))]
    pub async fn execute_job(&self, claim: &Claim) -> Result<(), HandlerFailure> {
        let payload: FileJob = serde_json::from_value(claim.payload.clone())
            .map_err(job_failure("invalid_file_payload", false))?;
        let result = match JobKind::from_wire(&claim.kind) {
            Some(JobKind::FileDeleteOriginal) => self.remove_original(payload.file_id).await,
            Some(JobKind::FileSynchronizeSearch) => self.synchronize_search(payload.file_id).await,
            _ => {
                return Err(HandlerFailure {
                    code: "unknown_job_kind",
                    retryable: false,
                });
            }
        };
        result.map_err(job_failure("file_integration_failed", true))
    }

    async fn remove_original(&self, file_id: Uuid) -> ApplicationResult<()> {
        let Some(snapshot) = repository::find(&self.database, file_id).await? else {
            return Ok(());
        };
        if !matches!(snapshot.state, FileState::Deleting | FileState::Deleted) {
            return Ok(());
        }
        let deletion_started_at = database_time(&self.database).await?;
        self.require_storage()?
            .delete_original(&snapshot.object_key)
            .await?;
        let transaction = self.database.begin().await?;
        let Some(current) = repository::lock(&transaction, file_id).await? else {
            return Ok(());
        };
        let now = database_time(&transaction).await?;
        // A signed PUT can still finish after expiry. Keep its quota until ingress's deadline.
        if current.state == FileState::Deleting
            && current.upload_expires_at
                + chrono::Duration::seconds(self.settings.upload_grace_seconds as i64)
                < deletion_started_at
        {
            repository::set_state(&transaction, current, FileState::Deleted, now, None).await?;
            self.enqueue_search(&transaction, file_id, TraceContext::default())
                .await?;
        }
        let now = database_time(&transaction).await?;
        repository::mark_cleanup_completed(&transaction, file_id, now).await?;
        transaction.commit().await?;
        Ok(())
    }

    async fn synchronize_search(&self, file_id: Uuid) -> ApplicationResult<()> {
        let search = self
            .search
            .as_ref()
            .ok_or(ApplicationError::IntegrationDisabled)?;
        for _ in 0..3 {
            let Some(snapshot) = repository::find(&self.database, file_id).await? else {
                return Ok(());
            };
            search.synchronize(&snapshot).await?;
            let transaction = self.database.begin().await?;
            let now = database_time(&transaction).await?;
            let current = repository::record_search_reconciliation(
                &transaction,
                file_id,
                snapshot.version,
                now,
            )
            .await?;
            transaction.commit().await?;
            if current {
                return Ok(());
            }
        }
        Err(ApplicationError::integration_unavailable(Fault::new(
            "search_reconciliation_contended",
        )))
    }

    pub async fn reconcile_files(&self) -> ApplicationResult<u64> {
        if self.storage.is_none() {
            return Ok(0);
        }
        let transaction = self.database.begin().await?;
        let now = database_time(&transaction).await?;
        repository::purge_tombstones(
            &transaction,
            TombstoneCutoffs {
                updated_before: now - chrono::Duration::days(self.settings.tombstone_days),
                upload_expired_before: now
                    - chrono::Duration::seconds(self.settings.upload_grace_seconds as i64),
                cleanup_completed_after: now - chrono::Duration::days(1),
            },
            MAINTENANCE_BATCH_SIZE,
        )
        .await?;
        let candidates = repository::lock_cleanup_candidates(
            &transaction,
            now,
            now - chrono::Duration::hours(1),
            MAINTENANCE_BATCH_SIZE,
        )
        .await?;
        let count = candidates.len() as u64;
        for candidate in candidates {
            let file_id = candidate.id;
            if matches!(
                candidate.state,
                FileState::Uploading | FileState::Transferring
            ) {
                repository::set_state(&transaction, candidate, FileState::Deleting, now, None)
                    .await?;
                self.enqueue_search(&transaction, file_id, TraceContext::default())
                    .await?;
            }
            repository::mark_cleanup_scheduled(&transaction, file_id, now).await?;
            jobs::enqueue(
                &transaction,
                Uuid::now_v7(),
                JobKind::FileDeleteOriginal.as_str(),
                &FileJob { file_id },
                TraceContext::default(),
            )
            .await?;
        }
        transaction.commit().await?;
        Ok(count)
    }

    pub async fn repair_search(&self) -> ApplicationResult<u64> {
        if self.search.is_none() {
            return Ok(0);
        }
        let transaction = self.database.begin().await?;
        let candidates =
            repository::search_repair_candidates(&transaction, MAINTENANCE_BATCH_SIZE).await?;
        for candidate in &candidates {
            self.enqueue_search(&transaction, candidate.id, TraceContext::default())
                .await?;
        }
        transaction.commit().await?;
        Ok(candidates.len() as u64)
    }
}
