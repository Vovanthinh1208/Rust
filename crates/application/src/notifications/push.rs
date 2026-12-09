use super::{NotificationService, repository};
use crate::JobKind;
use crate::diagnostics::job_failure;
use crate::{
    ApplicationResult,
    authorization::{Action, PostFacts},
    database::database_time,
    identity::{
        repository::{accounts, sessions},
        service::principal,
    },
    notifications::PushDeliveryState,
    organizations::lock_organization,
    posts::{PostState, find_post},
};
use jobs::{Claim, HandlerFailure};
use sea_orm::TransactionTrait;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Serialize, Deserialize)]
pub(super) struct PushJob {
    pub delivery_id: Uuid,
}
struct PreparedPush {
    device_id: Uuid,
    device_version: i64,
    token: String,
    notification_id: Uuid,
}

impl NotificationService {
    #[tracing::instrument(skip_all, fields(job_id = %claim.id, request_id = %claim.request_id))]
    pub async fn execute_job(&self, claim: &Claim) -> Result<(), HandlerFailure> {
        if claim.kind != JobKind::FcmDelivery.as_str() {
            return Err(HandlerFailure {
                code: "unknown_notification_job",
                retryable: false,
            });
        }
        let payload: PushJob = serde_json::from_value(claim.payload.clone())
            .map_err(job_failure("invalid_push_payload", false))?;
        let fcm = self.fcm.as_ref().ok_or(HandlerFailure {
            code: "fcm_disabled",
            retryable: false,
        })?;
        let prepared = self
            .prepare_push(payload.delivery_id)
            .await
            .map_err(job_failure("push_preparation_failed", true))?;
        let Some(prepared) = prepared else {
            self.finish_push(payload.delivery_id, PushDeliveryState::Skipped)
                .await
                .map_err(job_failure("push_storage_failed", true))?;
            return Ok(());
        };
        match fcm
            .send(
                &prepared.token,
                prepared.notification_id,
                payload.delivery_id,
            )
            .await
        {
            Ok(()) => self
                .finish_push(payload.delivery_id, PushDeliveryState::Sent)
                .await
                .map_err(job_failure("push_storage_failed", true)),
            Err(failure) if failure.unregistered => {
                repository::delete_device_version(
                    &self.database,
                    prepared.device_id,
                    prepared.device_version,
                )
                .await
                .map_err(job_failure("push_storage_failed", true))?;
                Ok(())
            }
            Err(failure) => {
                if let Some(seconds) = failure.retry_after_seconds {
                    jobs::PostgresQueue::new(self.database.clone())
                        .defer_retry(claim, seconds)
                        .await
                        .map_err(job_failure("push_retry_schedule_failed", true))?;
                }
                Err(HandlerFailure {
                    code: failure.code,
                    retryable: failure.retryable,
                })
            }
        }
    }

    async fn finish_push(
        &self,
        delivery_id: Uuid,
        state: PushDeliveryState,
    ) -> ApplicationResult<()> {
        repository::finish_delivery(&self.database, delivery_id, state).await?;
        Ok(())
    }

    async fn prepare_push(&self, delivery_id: Uuid) -> ApplicationResult<Option<PreparedPush>> {
        let Some(delivery) = repository::find_pending_delivery(&self.database, delivery_id).await?
        else {
            return Ok(None);
        };
        let Some(snapshot) =
            repository::find_notification(&self.database, delivery.notification_id).await?
        else {
            return Ok(None);
        };
        let transaction = self.database.begin().await?;
        let Some(recipient) = accounts::lock_account(&transaction, snapshot.recipient_id)
            .await?
            .filter(|account| {
                account.active
                    && account.verified
                    && (!account.administrator || account.totp_secret.is_some())
            })
        else {
            return Ok(None);
        };
        let Some(organization) = lock_organization(&transaction, snapshot.organization_id).await?
        else {
            return Ok(None);
        };
        let Some(notification) =
            repository::find_unread_visible(&transaction, recipient.id, snapshot.id).await?
        else {
            return Ok(None);
        };
        let post = find_post(&transaction, notification.post_id)
            .await?
            .ok_or(crate::ApplicationError::NotFound)?;
        self.identity.authorization.require_post(
            principal(&recipient),
            Action::ReadPost,
            PostFacts {
                id: post.id,
                organization_id: post.organization_id,
                organization_owner_id: organization.owner_id,
                author_id: post.author_id,
                published: post.state == PostState::Published,
                deleted: post.state == PostState::Deleted,
                organization_member: true,
            },
        )?;
        let preferences = repository::preferences(&transaction, recipient.id).await?;
        if !preferences.post_comments || !preferences.push_enabled {
            return Ok(None);
        }
        let Some(device) = repository::lock_device(&transaction, delivery.device_id)
            .await?
            .filter(|device| {
                device.account_id == recipient.id && device.version == delivery.device_version
            })
        else {
            return Ok(None);
        };
        let now = database_time(&transaction).await?;
        if device.expires_at <= now {
            return Ok(None);
        }
        if !sessions::is_live_for_account(
            &transaction,
            device.session_id,
            recipient.id,
            recipient.security_version,
            now,
        )
        .await?
        {
            return Ok(None);
        }
        if repository::find_pending_delivery(&transaction, delivery_id)
            .await?
            .is_none()
        {
            return Ok(None);
        }
        let token = self.identity.settings.secret_keys.decrypt(
            &format!("fcm-device:{}", device.id),
            &device.encrypted_token,
        )?;
        let token = String::from_utf8(token).map_err(crate::ApplicationError::internal)?;
        transaction.commit().await?;
        Ok(Some(PreparedPush {
            device_id: device.id,
            device_version: device.version,
            token,
            notification_id: notification.id,
        }))
    }
}
