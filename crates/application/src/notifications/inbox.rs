use super::{NotificationService, NotificationSummary, repository};
use crate::{
    ApplicationError, ApplicationResult,
    database::database_time,
    identity::AuthenticatedSession,
    pagination::{ChronologicalPageRequest, ChronologicalPosition, Page},
};
use sea_orm::TransactionTrait;
use uuid::Uuid;

/// Notifications marked read by one batch request.
const MARK_READ_BATCH_SIZE: u64 = 1000;

impl NotificationService {
    pub async fn list_notifications(
        &self,
        actor: &AuthenticatedSession,
        limit: Option<u64>,
        cursor: Option<&str>,
    ) -> ApplicationResult<Page<NotificationSummary>> {
        let scope = format!("notifications:{}", actor.account_id());
        let page = ChronologicalPageRequest::parse(limit, cursor, &scope)?;
        let transaction = self.database.begin().await?;
        self.identity
            .lock_authenticated_account(&transaction, actor, false)
            .await?;
        let rows = repository::list_visible_page(&transaction, actor.account_id(), &page).await?;
        let page = Page::from_chronological_rows(rows, page, &scope, |row| ChronologicalPosition {
            created_at: row.created_at,
            id: row.id,
        });
        transaction.commit().await?;
        Ok(Page {
            items: page.items.into_iter().map(Into::into).collect(),
            next_cursor: page.next_cursor,
        })
    }

    pub async fn get_notification(
        &self,
        actor: &AuthenticatedSession,
        notification_id: Uuid,
    ) -> ApplicationResult<NotificationSummary> {
        let transaction = self.database.begin().await?;
        self.identity
            .lock_authenticated_account(&transaction, actor, false)
            .await?;
        let row = repository::find_visible(&transaction, actor.account_id(), notification_id)
            .await?
            .ok_or(ApplicationError::NotFound)?;
        transaction.commit().await?;
        Ok(row.into())
    }

    pub async fn unread_count(&self, actor: &AuthenticatedSession) -> ApplicationResult<u64> {
        let transaction = self.database.begin().await?;
        self.identity
            .lock_authenticated_account(&transaction, actor, false)
            .await?;
        let count = repository::count_unread_visible(&transaction, actor.account_id()).await?;
        transaction.commit().await?;
        Ok(count)
    }

    pub async fn mark_read(
        &self,
        actor: &AuthenticatedSession,
        notification_id: Uuid,
    ) -> ApplicationResult<()> {
        let transaction = self.database.begin().await?;
        self.identity
            .lock_authenticated_account(&transaction, actor, false)
            .await?;
        let row = repository::find_visible(&transaction, actor.account_id(), notification_id)
            .await?
            .ok_or(ApplicationError::NotFound)?;
        if row.read_at.is_none() {
            let read_at = database_time(&transaction).await?;
            repository::mark_read(&transaction, actor.account_id(), notification_id, read_at)
                .await?;
        }
        transaction.commit().await?;
        Ok(())
    }

    pub async fn mark_read_batch(&self, actor: &AuthenticatedSession) -> ApplicationResult<u64> {
        let transaction = self.database.begin().await?;
        self.identity
            .lock_authenticated_account(&transaction, actor, false)
            .await?;
        let read_at = database_time(&transaction).await?;
        let updated = repository::mark_visible_read(
            &transaction,
            actor.account_id(),
            read_at,
            MARK_READ_BATCH_SIZE,
        )
        .await?;
        transaction.commit().await?;
        Ok(updated)
    }
}
