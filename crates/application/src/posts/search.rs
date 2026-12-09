use super::{PostService, PostSummary, repository};
use crate::JobKind;
use crate::diagnostics::job_failure;
use crate::{
    ApplicationError, ApplicationResult,
    database::database_time,
    identity::AuthenticatedSession,
    pagination::{NumberedPageRequest, SEARCH_WINDOW_LIMIT, SearchPage},
    posts::PostState,
};
use jobs::{Claim, HandlerFailure, TraceContext};
use sea_orm::TransactionTrait;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Posts registered for search repair in one maintenance pass.
const SEARCH_REPAIR_BATCH_SIZE: u64 = 100;

#[derive(Serialize, Deserialize)]
struct PostJob {
    post_id: Uuid,
}

impl PostService {
    pub async fn initialize_search(&self) -> ApplicationResult<()> {
        if let Some(search) = &self.search {
            search
                .initialize(&["title", "body"], &["organization_id"], &["id", "version"])
                .await?;
        }
        Ok(())
    }

    pub async fn search_posts(
        &self,
        actor: &AuthenticatedSession,
        organization_id: Uuid,
        query: &str,
        page: Option<usize>,
        per_page: Option<usize>,
    ) -> ApplicationResult<SearchPage<PostSummary>> {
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
                format!("organization_id = \"{organization_id}\""),
                SEARCH_WINDOW_LIMIT,
            )
            .await?;
        let transaction = self.database.begin().await?;
        let organization = self
            .organizations
            .require_member_in_transaction(&transaction, actor, organization_id)
            .await?;
        let mut rows =
            repository::find_published_hits(&transaction, organization_id, &hits).await?;
        for row in &rows {
            self.require_read(actor, row, organization.owner_id)?;
        }
        rows.sort_by_key(|row| {
            hits.iter()
                .position(|hit| hit.id == row.id)
                .unwrap_or(usize::MAX)
        });
        let page = page.from_authorized_rows(rows);
        let items = self
            .summaries(&transaction, organization_id, page.items)
            .await?;
        transaction.commit().await?;
        Ok(SearchPage {
            items,
            page: page.page,
            per_page: page.per_page,
            total_in_window: page.total_in_window,
            search_window_limit: page.search_window_limit,
            has_next_page: page.has_next_page,
        })
    }

    pub(super) async fn enqueue_search(
        &self,
        transaction: &sea_orm::DatabaseTransaction,
        post_id: Uuid,
        trace: TraceContext,
    ) -> ApplicationResult<()> {
        if self.search.is_some() {
            jobs::enqueue(
                transaction,
                Uuid::now_v7(),
                JobKind::PostSearch.as_str(),
                &PostJob { post_id },
                trace,
            )
            .await?;
        }
        Ok(())
    }

    #[tracing::instrument(skip_all, fields(job_id = %claim.id, request_id = %claim.request_id))]
    pub async fn execute_job(&self, claim: &Claim) -> Result<(), HandlerFailure> {
        if claim.kind != JobKind::PostSearch.as_str() {
            return Err(HandlerFailure {
                code: "unknown_post_job",
                retryable: false,
            });
        }
        let payload: PostJob = serde_json::from_value(claim.payload.clone())
            .map_err(job_failure("invalid_post_payload", false))?;
        self.synchronize_post(payload.post_id)
            .await
            .map_err(job_failure("post_search_failed", true))
    }

    async fn synchronize_post(&self, post_id: Uuid) -> ApplicationResult<()> {
        let Some(search) = &self.search else {
            return Ok(());
        };
        let Some(snapshot) = repository::find(&self.database, post_id).await? else {
            return search.delete(post_id).await;
        };
        if snapshot.state == PostState::Published {
            search.upsert(serde_json::json!({"id":snapshot.id,"organization_id":snapshot.organization_id,"version":snapshot.version,"title":snapshot.title,"body":snapshot.body})).await?;
        } else {
            search.delete(post_id).await?;
        }
        let transaction = self.database.begin().await?;
        let Some(current) = repository::lock_by_id(&transaction, post_id).await? else {
            return Ok(());
        };
        if current.version == snapshot.version {
            let reconciled_at = database_time(&transaction).await?;
            repository::record_search_reconciliation(&transaction, current, reconciled_at).await?;
        } else {
            self.enqueue_search(&transaction, post_id, TraceContext::default())
                .await?;
        }
        transaction.commit().await?;
        Ok(())
    }

    pub async fn repair_search(&self) -> ApplicationResult<u64> {
        if self.search.is_none() {
            return Ok(0);
        }
        let transaction = self.database.begin().await?;
        let rows =
            repository::search_repair_candidates(&transaction, SEARCH_REPAIR_BATCH_SIZE).await?;
        for row in &rows {
            self.enqueue_search(&transaction, row.id, TraceContext::default())
                .await?;
        }
        transaction.commit().await?;
        Ok(rows.len() as u64)
    }
}
