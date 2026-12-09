use super::{ProfileService, ProfileSummary, repository};
use crate::JobKind;
use crate::diagnostics::job_failure;
use crate::{
    ApplicationError, ApplicationResult,
    database::database_time,
    identity::AuthenticatedSession,
    pagination::{NumberedPageRequest, SEARCH_WINDOW_LIMIT, SearchPage},
};
use jobs::{Claim, HandlerFailure, TraceContext};
use sea_orm::TransactionTrait;
use uuid::Uuid;

use super::search_jobs::ProfileJob;

/// Profiles registered for search repair in one maintenance pass.
const SEARCH_REPAIR_BATCH_SIZE: u64 = 100;

impl ProfileService {
    pub async fn initialize_search(&self) -> ApplicationResult<()> {
        if let Some(search) = &self.search {
            search
                .initialize(
                    &["display_name", "bio"],
                    &["organization_ids"],
                    &["id", "version"],
                )
                .await?;
        }
        Ok(())
    }

    pub async fn search_users(
        &self,
        actor: &AuthenticatedSession,
        organization_id: Uuid,
        query: &str,
        page: Option<usize>,
        per_page: Option<usize>,
    ) -> ApplicationResult<SearchPage<ProfileSummary>> {
        let page = NumberedPageRequest::parse(page, per_page)?;
        let search = self
            .search
            .as_ref()
            .ok_or(ApplicationError::IntegrationDisabled)?;
        self.organizations
            .get_organization(actor, organization_id)
            .await?;
        let hits = search
            .candidates(
                query,
                format!("organization_ids = \"{organization_id}\""),
                SEARCH_WINDOW_LIMIT,
            )
            .await?;
        let transaction = self.database.begin().await?;
        self.organizations
            .require_member_in_transaction(&transaction, actor, organization_id)
            .await?;
        let mut rows = repository::find_visible_hits(&transaction, organization_id, &hits).await?;
        rows.sort_by_key(|row| {
            hits.iter()
                .position(|hit| hit.id == row.id)
                .unwrap_or(usize::MAX)
        });
        transaction.commit().await?;
        Ok(page.from_authorized_rows(rows.into_iter().map(Into::into).collect()))
    }

    #[tracing::instrument(skip_all, fields(job_id = %claim.id, request_id = %claim.request_id))]
    pub async fn execute_job(&self, claim: &Claim) -> Result<(), HandlerFailure> {
        if claim.kind != JobKind::ProfileSearch.as_str() {
            return Err(HandlerFailure {
                code: "unknown_profile_job",
                retryable: false,
            });
        }
        let payload: ProfileJob = serde_json::from_value(claim.payload.clone())
            .map_err(job_failure("invalid_profile_payload", false))?;
        self.synchronize_profile(payload.account_id)
            .await
            .map_err(job_failure("profile_search_failed", true))
    }

    async fn synchronize_profile(&self, account_id: Uuid) -> ApplicationResult<()> {
        let Some(search) = &self.search else {
            return Ok(());
        };
        let Some(snapshot) = repository::for_account(&self.database, account_id).await? else {
            return Ok(());
        };
        let organizations = repository::organization_ids(&self.database, account_id).await?;
        let active = repository::active(&self.database, account_id).await?;
        if active && !organizations.is_empty() {
            search.upsert(serde_json::json!({"id":snapshot.id,"version":snapshot.version,"organization_ids":organizations,"display_name":snapshot.display_name,"bio":snapshot.bio})).await?;
        } else {
            search.delete(snapshot.id).await?;
        }
        let transaction = self.database.begin().await?;
        let Some(current) = repository::lock(&transaction, snapshot.id).await? else {
            return Ok(());
        };
        if current.version == snapshot.version
            && repository::organization_ids(&transaction, account_id).await? == organizations
            && repository::active(&transaction, account_id).await? == active
        {
            let reconciled_at = database_time(&transaction).await?;
            repository::record_search_reconciliation(&transaction, current, reconciled_at).await?;
        } else {
            super::enqueue_search(&transaction, account_id, TraceContext::default()).await?;
        }
        transaction.commit().await?;
        Ok(())
    }

    pub async fn repair_search(&self) -> ApplicationResult<u64> {
        if self.search.is_none() {
            return Ok(0);
        }
        let transaction = self.database.begin().await?;
        let profiles =
            repository::search_repair_candidates(&transaction, SEARCH_REPAIR_BATCH_SIZE).await?;
        for profile in &profiles {
            super::enqueue_search(&transaction, profile.account_id, TraceContext::default())
                .await?;
        }
        transaction.commit().await?;
        Ok(profiles.len() as u64)
    }
}
