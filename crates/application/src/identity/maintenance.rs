use super::{
    IdentityService,
    repository::{challenges, deliveries, oauth, security, sessions},
};
use crate::{ApplicationError, ApplicationResult, database::database_time};
use sea_orm::TransactionTrait;

/// Rows removed per table in one bounded cleanup transaction.
const CLEANUP_BATCH_SIZE: u64 = 1000;

impl IdentityService {
    pub async fn cleanup_audit_events(&self, retention_days: i64) -> ApplicationResult<u64> {
        if !(1..=36500).contains(&retention_days) {
            return Err(ApplicationError::InvalidInput("invalid audit retention"));
        }
        let transaction = self.database.begin().await?;
        let cutoff = database_time(&transaction).await? - chrono::Duration::days(retention_days);
        let deleted =
            security::delete_audit_events_before(&transaction, cutoff, CLEANUP_BATCH_SIZE).await?;
        transaction.commit().await?;
        Ok(deleted)
    }

    pub async fn cleanup_expired_authentication(&self) -> ApplicationResult<u64> {
        let transaction = self.database.begin().await?;
        let now = database_time(&transaction).await?;
        let mut deleted = sessions::delete_expired(&transaction, now, CLEANUP_BATCH_SIZE).await?;
        deleted += challenges::delete_expired(&transaction, now, CLEANUP_BATCH_SIZE).await?;
        deleted += oauth::delete_expired_flows(&transaction, now, CLEANUP_BATCH_SIZE).await?;
        deleted +=
            oauth::delete_expired_native_flows(&transaction, now, CLEANUP_BATCH_SIZE).await?;
        deleted +=
            security::delete_expired_rate_limits(&transaction, now, CLEANUP_BATCH_SIZE).await?;
        deleted += deliveries::delete_expired(&transaction, now, CLEANUP_BATCH_SIZE).await?;
        transaction.commit().await?;
        Ok(deleted)
    }
}
