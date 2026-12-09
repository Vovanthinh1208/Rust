use super::{NotificationPreferences, NotificationService, repository};
use crate::{ApplicationResult, identity::AuthenticatedSession};
use sea_orm::TransactionTrait;

impl NotificationService {
    pub async fn get_preferences(
        &self,
        actor: &AuthenticatedSession,
    ) -> ApplicationResult<NotificationPreferences> {
        let transaction = self.database.begin().await?;
        self.identity
            .lock_authenticated_account(&transaction, actor, false)
            .await?;
        let result = repository::preferences(&transaction, actor.account_id()).await?;
        transaction.commit().await?;
        Ok(result)
    }

    pub async fn save_preferences(
        &self,
        actor: &AuthenticatedSession,
        preferences: NotificationPreferences,
    ) -> ApplicationResult<NotificationPreferences> {
        let transaction = self.database.begin().await?;
        self.identity
            .lock_authenticated_account(&transaction, actor, false)
            .await?;
        repository::save_preferences(&transaction, actor.account_id(), preferences).await?;
        transaction.commit().await?;
        Ok(preferences)
    }
}
