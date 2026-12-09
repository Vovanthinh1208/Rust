use super::{NotificationService, repository};
use crate::{ApplicationError, ApplicationResult, database::database_time};
use sea_orm::TransactionTrait;

/// Rows removed per table in one bounded cleanup transaction.
const CLEANUP_BATCH_SIZE: u64 = 1000;

impl NotificationService {
    pub async fn cleanup(&self, retention_days: i64) -> ApplicationResult<u64> {
        if !(1..=36500).contains(&retention_days) {
            return Err(ApplicationError::InvalidInput(
                "invalid notification retention",
            ));
        }
        let transaction = self.database.begin().await?;
        let now = database_time(&transaction).await?;
        let mut removed =
            repository::delete_expired_devices(&transaction, now, CLEANUP_BATCH_SIZE).await?;
        let cutoff = now - chrono::Duration::days(retention_days);
        removed +=
            repository::delete_notifications_before(&transaction, cutoff, CLEANUP_BATCH_SIZE)
                .await?;
        transaction.commit().await?;
        Ok(removed)
    }
}
