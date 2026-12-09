use super::{NotificationService, entities::notification, push::PushJob, repository};
use crate::JobKind;
use crate::{
    ApplicationResult,
    database::database_time,
    posts::entities::{comment, post},
};
use jobs::TraceContext;
use uuid::Uuid;

/// Devices that receive one comment notification.
const MAX_PUSH_DEVICES: u64 = 20;

impl NotificationService {
    pub(crate) async fn notify_comment_in_transaction(
        &self,
        transaction: &sea_orm::DatabaseTransaction,
        post: &post::Model,
        comment: &comment::Model,
        trace: TraceContext,
    ) -> ApplicationResult<()> {
        if comment.author_id == post.author_id {
            return Ok(());
        }
        if !repository::is_eligible_member(transaction, post.organization_id, post.author_id)
            .await?
        {
            return Ok(());
        }
        let preferences = repository::preferences(transaction, post.author_id).await?;
        if !preferences.post_comments {
            return Ok(());
        }
        let now = database_time(transaction).await?;
        let notification_id = Uuid::now_v7();
        let inserted = repository::insert_comment_notification(
            transaction,
            notification::Model {
                id: notification_id,
                recipient_id: post.author_id,
                actor_id: comment.author_id,
                organization_id: post.organization_id,
                post_id: post.id,
                comment_id: comment.id,
                created_at: now,
                read_at: None,
            },
        )
        .await?;
        if inserted == 0 || !preferences.push_enabled || self.fcm.is_none() {
            return Ok(());
        }
        let devices =
            repository::lock_live_devices(transaction, post.author_id, now, MAX_PUSH_DEVICES)
                .await?;
        for device in devices {
            let delivery =
                repository::insert_push_delivery(transaction, notification_id, &device, now)
                    .await?;
            jobs::enqueue(
                transaction,
                Uuid::now_v7(),
                JobKind::FcmDelivery.as_str(),
                &PushJob {
                    delivery_id: delivery.id,
                },
                trace,
            )
            .await?;
        }
        Ok(())
    }
}
