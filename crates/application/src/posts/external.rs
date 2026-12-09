use super::{PostService, PostSummary, repository, types::facts};
use crate::{ApplicationError, ApplicationResult, api_access::ApiScope};
use sea_orm::TransactionTrait;

impl PostService {
    pub async fn list_for_api_client(
        &self,
        grant: &crate::api_access::ApiAdmission,
        limit: Option<u64>,
        cursor: Option<&str>,
    ) -> ApplicationResult<crate::pagination::Page<PostSummary>> {
        if grant.scope() != ApiScope::PostsRead {
            return Err(ApplicationError::Forbidden);
        }
        let scope = format!(
            "external_posts:{}:{}",
            grant.organization_id(),
            grant.client_id()
        );
        let page = crate::pagination::ChronologicalPageRequest::parse(limit, cursor, &scope)?;
        let transaction = self.database.begin().await?;
        let rows =
            repository::list_published_page(&transaction, grant.organization_id(), &page).await?;
        for row in &rows {
            self.identity.authorization.require_external_post(
                grant.client_id(),
                grant.organization_id(),
                facts(row, grant.organization_owner_id()),
            )?;
        }
        let page = crate::pagination::Page::from_chronological_rows(rows, page, &scope, |row| {
            crate::pagination::ChronologicalPosition {
                created_at: row.created_at,
                id: row.id,
            }
        });
        let items = self
            .summaries(&transaction, grant.organization_id(), page.items)
            .await?;
        transaction.commit().await?;
        Ok(crate::pagination::Page {
            items,
            next_cursor: page.next_cursor,
        })
    }
}
