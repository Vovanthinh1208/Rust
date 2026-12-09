use super::{
    NotificationService, PushDeviceSummary,
    repository::{self, DeviceBinding},
    validation,
};
use crate::{
    ApplicationError, ApplicationResult, database::database_time, identity::AuthenticatedSession,
    notifications::PushPlatform,
};
use sea_orm::TransactionTrait;
use uuid::Uuid;

/// Live devices that one account may register.
const MAX_DEVICES_PER_ACCOUNT: u64 = 20;

impl NotificationService {
    #[tracing::instrument(skip_all, fields(account_id = %actor.account_id()))]
    pub async fn register_device(
        &self,
        actor: &AuthenticatedSession,
        token: &str,
        platform: PushPlatform,
    ) -> ApplicationResult<PushDeviceSummary> {
        if self.fcm.is_none() {
            return Err(ApplicationError::IntegrationDisabled);
        }
        validation::device_token(token)?;
        let transaction = self.database.begin().await?;
        self.identity
            .lock_authenticated_account(&transaction, actor, false)
            .await?;
        let now = database_time(&transaction).await?;
        let token_hash = auth_core::token::hash_token(&format!("FCM registration v1:{token}"));
        let current = repository::lock_device_by_token_hash(&transaction, &token_hash).await?;
        let count = repository::count_live_devices(&transaction, actor.account_id(), now).await?;
        if count >= MAX_DEVICES_PER_ACCOUNT
            && !current
                .as_ref()
                .is_some_and(|row| row.account_id == actor.account_id() && row.expires_at > now)
        {
            return Err(ApplicationError::Conflict);
        }
        let expires_at = now + chrono::Duration::days(30);
        let row = match current {
            Some(row) => {
                let same_binding = row.account_id == actor.account_id()
                    && row.session_id == actor.session_id()
                    && row.platform == platform
                    && row.expires_at > now;
                let version = if same_binding {
                    row.version
                } else {
                    row.version
                        .checked_add(1)
                        .ok_or(ApplicationError::Conflict)?
                };
                let encrypted = self
                    .identity
                    .settings
                    .secret_keys
                    .encrypt(&format!("fcm-device:{}", row.id), token.as_bytes())?;
                repository::rebind_device(
                    &transaction,
                    row,
                    DeviceBinding {
                        account_id: actor.account_id(),
                        session_id: actor.session_id(),
                        encrypted_token: encrypted,
                        platform,
                        version,
                        expires_at,
                    },
                )
                .await?
            }
            None => {
                let id = Uuid::now_v7();
                let encrypted = self
                    .identity
                    .settings
                    .secret_keys
                    .encrypt(&format!("fcm-device:{id}"), token.as_bytes())?;
                repository::insert_device(
                    &transaction,
                    id,
                    token_hash,
                    DeviceBinding {
                        account_id: actor.account_id(),
                        session_id: actor.session_id(),
                        encrypted_token: encrypted,
                        platform,
                        version: 1,
                        expires_at,
                    },
                    now,
                )
                .await?
            }
        };
        transaction.commit().await?;
        Ok(row.into())
    }

    pub async fn list_devices(
        &self,
        actor: &AuthenticatedSession,
    ) -> ApplicationResult<Vec<PushDeviceSummary>> {
        let transaction = self.database.begin().await?;
        self.identity
            .lock_authenticated_account(&transaction, actor, false)
            .await?;
        let now = database_time(&transaction).await?;
        let rows = repository::list_live_devices(
            &transaction,
            actor.account_id(),
            now,
            MAX_DEVICES_PER_ACCOUNT,
        )
        .await?;
        transaction.commit().await?;
        Ok(rows.into_iter().map(Into::into).collect())
    }

    pub async fn remove_device(
        &self,
        actor: &AuthenticatedSession,
        device_id: Uuid,
    ) -> ApplicationResult<()> {
        let transaction = self.database.begin().await?;
        self.identity
            .lock_authenticated_account(&transaction, actor, false)
            .await?;
        let removed =
            repository::delete_device(&transaction, actor.account_id(), device_id).await?;
        if removed != 1 {
            return Err(ApplicationError::NotFound);
        }
        transaction.commit().await?;
        Ok(())
    }
}
