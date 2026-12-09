use super::{
    NotificationPreferences, PushDeliveryState, PushPlatform,
    entities::{notification, notification_preference, push_delivery, push_device},
};
use crate::{
    identity::entities::account,
    organizations::entities::membership,
    pagination::ChronologicalPageRequest,
    posts::entities::{comment, post},
};
use chrono::{DateTime, Utc};
use sea_orm::{
    ActiveModelTrait, ColumnTrait, ConnectionTrait, DatabaseTransaction, DbErr, EntityTrait,
    ExprTrait, IntoActiveModel, JoinType, PaginatorTrait, QueryFilter, QueryOrder, QuerySelect,
    QueryTrait, Select, Set,
    sea_query::{Expr, Func, LockType, OnConflict},
};
use uuid::Uuid;

/// Notifications that the recipient may still see: the recipient is a member, the post is
/// published, and the comment exists.
fn visible(recipient_id: Uuid) -> Select<notification::Entity> {
    notification::Entity::find()
        .join(
            JoinType::InnerJoin,
            notification::Entity::belongs_to(post::Entity)
                .from(notification::Column::PostId)
                .to(post::Column::Id)
                .into(),
        )
        .join(
            JoinType::InnerJoin,
            notification::Entity::belongs_to(comment::Entity)
                .from(notification::Column::CommentId)
                .to(comment::Column::Id)
                .into(),
        )
        .join(
            JoinType::InnerJoin,
            notification::Entity::belongs_to(membership::Entity)
                .from(notification::Column::OrganizationId)
                .to(membership::Column::OrganizationId)
                .into(),
        )
        .filter(notification::Column::RecipientId.eq(recipient_id))
        .filter(membership::Column::AccountId.eq(recipient_id))
        .filter(crate::posts::published_condition())
        .filter(comment::Column::Deleted.eq(false))
}

pub(super) async fn preferences(
    connection: &impl ConnectionTrait,
    account_id: Uuid,
) -> Result<NotificationPreferences, sea_orm::DbErr> {
    Ok(notification_preference::Entity::find()
        .filter(notification_preference::Column::AccountId.eq(account_id))
        .one(connection)
        .await?
        .map(|row| NotificationPreferences {
            post_comments: row.post_comments,
            push_enabled: row.push_enabled,
        })
        .unwrap_or_default())
}

// Inbox

/// Return one chronological page of notifications visible to the recipient.
pub(super) async fn list_visible_page(
    connection: &impl ConnectionTrait,
    recipient_id: Uuid,
    page: &ChronologicalPageRequest,
) -> Result<Vec<notification::Model>, DbErr> {
    visible(recipient_id)
        .filter(page.condition(
            (notification::Entity, notification::Column::CreatedAt),
            (notification::Entity, notification::Column::Id),
        ))
        .order_by_desc(notification::Column::CreatedAt)
        .order_by_desc(notification::Column::Id)
        .limit(page.limit + 1)
        .all(connection)
        .await
}

pub(super) async fn find_visible(
    connection: &impl ConnectionTrait,
    recipient_id: Uuid,
    notification_id: Uuid,
) -> Result<Option<notification::Model>, DbErr> {
    visible(recipient_id)
        .filter(notification::Column::Id.eq(notification_id))
        .one(connection)
        .await
}

pub(super) async fn find_unread_visible(
    connection: &impl ConnectionTrait,
    recipient_id: Uuid,
    notification_id: Uuid,
) -> Result<Option<notification::Model>, DbErr> {
    visible(recipient_id)
        .filter(notification::Column::Id.eq(notification_id))
        .filter(notification::Column::ReadAt.is_null())
        .one(connection)
        .await
}

pub(super) async fn count_unread_visible(
    connection: &impl ConnectionTrait,
    recipient_id: Uuid,
) -> Result<u64, DbErr> {
    visible(recipient_id)
        .filter(notification::Column::ReadAt.is_null())
        .count(connection)
        .await
}

pub(super) async fn mark_read(
    transaction: &DatabaseTransaction,
    recipient_id: Uuid,
    notification_id: Uuid,
    read_at: DateTime<Utc>,
) -> Result<(), DbErr> {
    notification::Entity::update_many()
        .col_expr(notification::Column::ReadAt, Expr::value(Some(read_at)))
        .filter(notification::Column::Id.eq(notification_id))
        .filter(notification::Column::RecipientId.eq(recipient_id))
        .filter(notification::Column::ReadAt.is_null())
        .exec(transaction)
        .await?;
    Ok(())
}

/// Mark at most `limit` unread visible notifications as read.
pub(super) async fn mark_visible_read(
    transaction: &DatabaseTransaction,
    recipient_id: Uuid,
    read_at: DateTime<Utc>,
    limit: u64,
) -> Result<u64, DbErr> {
    let selected = visible(recipient_id)
        .select_only()
        .column(notification::Column::Id)
        .filter(notification::Column::ReadAt.is_null())
        .order_by_asc(notification::Column::Id)
        .limit(limit)
        .into_query();
    Ok(notification::Entity::update_many()
        .col_expr(notification::Column::ReadAt, Expr::value(Some(read_at)))
        .filter(notification::Column::Id.in_subquery(selected))
        .filter(notification::Column::RecipientId.eq(recipient_id))
        .filter(notification::Column::ReadAt.is_null())
        .exec(transaction)
        .await?
        .rows_affected)
}

pub(super) async fn find_notification(
    connection: &impl ConnectionTrait,
    notification_id: Uuid,
) -> Result<Option<notification::Model>, DbErr> {
    notification::Entity::find_by_id(notification_id)
        .one(connection)
        .await
}

// Comment notifications

/// Check that the account is active, verified, and a member of the organization.
/// This read takes no account lock; the caller already holds the organization lock.
pub(super) async fn is_eligible_member(
    connection: &impl ConnectionTrait,
    organization_id: Uuid,
    account_id: Uuid,
) -> Result<bool, DbErr> {
    let account = account::Entity::find_by_id(account_id)
        .filter(account::Column::Active.eq(true))
        .filter(account::Column::Verified.eq(true))
        .one(connection)
        .await?;
    let member = membership::Entity::find()
        .filter(membership::Column::OrganizationId.eq(organization_id))
        .filter(membership::Column::AccountId.eq(account_id))
        .one(connection)
        .await?;
    Ok(account.is_some() && member.is_some())
}

/// Insert a comment notification once per comment and recipient. Return the inserted row count.
pub(super) async fn insert_comment_notification(
    transaction: &DatabaseTransaction,
    row: notification::Model,
) -> Result<u64, DbErr> {
    notification::Entity::insert(row.into_active_model())
        .on_conflict(
            OnConflict::columns([
                notification::Column::CommentId,
                notification::Column::RecipientId,
            ])
            .do_nothing()
            .to_owned(),
        )
        .exec_without_returning(transaction)
        .await
}

pub(super) async fn insert_push_delivery(
    transaction: &DatabaseTransaction,
    notification_id: Uuid,
    device: &push_device::Model,
    created_at: DateTime<Utc>,
) -> Result<push_delivery::Model, DbErr> {
    push_delivery::ActiveModel {
        id: Set(Uuid::now_v7()),
        notification_id: Set(notification_id),
        device_id: Set(device.id),
        device_version: Set(device.version),
        state: Set(PushDeliveryState::Pending),
        created_at: Set(created_at),
    }
    .insert(transaction)
    .await
}

// Preferences

pub(super) async fn save_preferences(
    transaction: &DatabaseTransaction,
    account_id: Uuid,
    preferences: NotificationPreferences,
) -> Result<(), DbErr> {
    let current = notification_preference::Entity::find()
        .filter(notification_preference::Column::AccountId.eq(account_id))
        .one(transaction)
        .await?;
    match current {
        Some(current) => {
            let mut updated = current.into_active_model();
            updated.post_comments = Set(preferences.post_comments);
            updated.push_enabled = Set(preferences.push_enabled);
            updated.update(transaction).await?;
        }
        None => {
            notification_preference::ActiveModel {
                id: Set(Uuid::now_v7()),
                account_id: Set(account_id),
                post_comments: Set(preferences.post_comments),
                push_enabled: Set(preferences.push_enabled),
            }
            .insert(transaction)
            .await?;
        }
    }
    Ok(())
}

// Devices

pub(super) async fn lock_device_by_token_hash(
    transaction: &DatabaseTransaction,
    token_hash: &str,
) -> Result<Option<push_device::Model>, DbErr> {
    push_device::Entity::find()
        .filter(push_device::Column::TokenHash.eq(token_hash))
        .lock(LockType::NoKeyUpdate)
        .one(transaction)
        .await
}

pub(super) async fn lock_device(
    transaction: &DatabaseTransaction,
    device_id: Uuid,
) -> Result<Option<push_device::Model>, DbErr> {
    push_device::Entity::find_by_id(device_id)
        .lock(LockType::NoKeyUpdate)
        .one(transaction)
        .await
}

pub(super) async fn count_live_devices(
    connection: &impl ConnectionTrait,
    account_id: Uuid,
    now: DateTime<Utc>,
) -> Result<u64, DbErr> {
    push_device::Entity::find()
        .filter(push_device::Column::AccountId.eq(account_id))
        .filter(push_device::Column::ExpiresAt.gt(now))
        .count(connection)
        .await
}

pub(super) async fn list_live_devices(
    connection: &impl ConnectionTrait,
    account_id: Uuid,
    now: DateTime<Utc>,
    limit: u64,
) -> Result<Vec<push_device::Model>, DbErr> {
    push_device::Entity::find()
        .filter(push_device::Column::AccountId.eq(account_id))
        .filter(push_device::Column::ExpiresAt.gt(now))
        .order_by_asc(push_device::Column::Id)
        .limit(limit)
        .all(connection)
        .await
}

pub(super) async fn lock_live_devices(
    transaction: &DatabaseTransaction,
    account_id: Uuid,
    now: DateTime<Utc>,
    limit: u64,
) -> Result<Vec<push_device::Model>, DbErr> {
    push_device::Entity::find()
        .filter(push_device::Column::AccountId.eq(account_id))
        .filter(push_device::Column::ExpiresAt.gt(now))
        .order_by_asc(push_device::Column::Id)
        .limit(limit)
        .lock(LockType::NoKeyUpdate)
        .all(transaction)
        .await
}

/// Session, platform, encrypted token, and expiry that a device registration binds.
pub(super) struct DeviceBinding {
    pub account_id: Uuid,
    pub session_id: Uuid,
    pub encrypted_token: String,
    pub platform: PushPlatform,
    pub version: i64,
    pub expires_at: DateTime<Utc>,
}

pub(super) async fn rebind_device(
    transaction: &DatabaseTransaction,
    device: push_device::Model,
    binding: DeviceBinding,
) -> Result<push_device::Model, DbErr> {
    let mut updated = device.into_active_model();
    updated.account_id = Set(binding.account_id);
    updated.session_id = Set(binding.session_id);
    updated.encrypted_token = Set(binding.encrypted_token);
    updated.platform = Set(binding.platform);
    updated.version = Set(binding.version);
    updated.expires_at = Set(binding.expires_at);
    updated.update(transaction).await
}

pub(super) async fn insert_device(
    transaction: &DatabaseTransaction,
    id: Uuid,
    token_hash: String,
    binding: DeviceBinding,
    created_at: DateTime<Utc>,
) -> Result<push_device::Model, DbErr> {
    push_device::ActiveModel {
        id: Set(id),
        account_id: Set(binding.account_id),
        session_id: Set(binding.session_id),
        token_hash: Set(token_hash),
        encrypted_token: Set(binding.encrypted_token),
        platform: Set(binding.platform),
        version: Set(binding.version),
        expires_at: Set(binding.expires_at),
        created_at: Set(created_at),
    }
    .insert(transaction)
    .await
}

/// Delete the account's device. Return the deleted row count.
pub(super) async fn delete_device(
    transaction: &DatabaseTransaction,
    account_id: Uuid,
    device_id: Uuid,
) -> Result<u64, DbErr> {
    Ok(push_device::Entity::delete_many()
        .filter(push_device::Column::Id.eq(device_id))
        .filter(push_device::Column::AccountId.eq(account_id))
        .exec(transaction)
        .await?
        .rows_affected)
}

/// Delete a device that the provider reported as unregistered, unless it was re-bound since.
pub(super) async fn delete_device_version(
    connection: &impl ConnectionTrait,
    device_id: Uuid,
    version: i64,
) -> Result<(), DbErr> {
    push_device::Entity::delete_many()
        .filter(push_device::Column::Id.eq(device_id))
        .filter(push_device::Column::Version.eq(version))
        .exec(connection)
        .await?;
    Ok(())
}

// Push deliveries

pub(super) async fn find_pending_delivery(
    connection: &impl ConnectionTrait,
    delivery_id: Uuid,
) -> Result<Option<push_delivery::Model>, DbErr> {
    push_delivery::Entity::find_by_id(delivery_id)
        .filter(push_delivery::Column::State.eq(PushDeliveryState::Pending))
        .one(connection)
        .await
}

/// Move a pending delivery to its final state. A finished delivery stays unchanged.
pub(super) async fn finish_delivery(
    connection: &impl ConnectionTrait,
    delivery_id: Uuid,
    state: PushDeliveryState,
) -> Result<(), DbErr> {
    push_delivery::Entity::update_many()
        .col_expr(push_delivery::Column::State, Expr::value(state))
        .filter(push_delivery::Column::Id.eq(delivery_id))
        .filter(push_delivery::Column::State.eq(PushDeliveryState::Pending))
        .exec(connection)
        .await?;
    Ok(())
}

// Retention

/// Delete at most `limit` devices that expired at `now`, oldest expiry first.
pub(super) async fn delete_expired_devices(
    transaction: &DatabaseTransaction,
    now: DateTime<Utc>,
    limit: u64,
) -> Result<u64, DbErr> {
    let expired = push_device::Entity::find()
        .select_only()
        .column(push_device::Column::Id)
        .filter(push_device::Column::ExpiresAt.lte(now))
        .order_by_asc(push_device::Column::ExpiresAt)
        .order_by_asc(push_device::Column::Id)
        .limit(limit)
        .into_query();
    Ok(push_device::Entity::delete_many()
        .filter(push_device::Column::Id.in_subquery(expired))
        // Recheck after waiting for a concurrent registration that renewed the device.
        .filter(Expr::col(push_device::Column::ExpiresAt).lte(Func::cust("clock_timestamp")))
        .exec(transaction)
        .await?
        .rows_affected)
}

/// Delete at most `limit` notifications created before `cutoff`, oldest first.
pub(super) async fn delete_notifications_before(
    transaction: &DatabaseTransaction,
    cutoff: DateTime<Utc>,
    limit: u64,
) -> Result<u64, DbErr> {
    let expired = notification::Entity::find()
        .select_only()
        .column(notification::Column::Id)
        .filter(notification::Column::CreatedAt.lt(cutoff))
        .order_by_asc(notification::Column::CreatedAt)
        .order_by_asc(notification::Column::Id)
        .limit(limit)
        .into_query();
    Ok(notification::Entity::delete_many()
        .filter(notification::Column::Id.in_subquery(expired))
        .filter(notification::Column::CreatedAt.lt(cutoff))
        .exec(transaction)
        .await?
        .rows_affected)
}
