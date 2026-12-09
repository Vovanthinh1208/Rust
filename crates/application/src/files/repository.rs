use super::{ReserveFile, entities::file};
use crate::{files::FileState, pagination::PageRequest};
use chrono::{DateTime, Utc};
use sea_orm::{
    ActiveModelTrait, ColumnTrait, Condition, ConnectionTrait, DatabaseTransaction, DbErr,
    EntityTrait, ExprTrait, IntoActiveModel, Order, PaginatorTrait, QueryFilter, QueryOrder,
    QuerySelect, QueryTrait, Set,
    sea_query::{Expr, LockBehavior, LockType, NullOrdering},
};
use uuid::Uuid;

pub async fn insert_reservation(
    transaction: &DatabaseTransaction,
    organization_id: Uuid,
    uploader_id: Uuid,
    input: ReserveFile,
    expires_at: DateTime<Utc>,
) -> Result<file::Model, DbErr> {
    let id = Uuid::now_v7();
    file::ActiveModel {
        id: Set(id),
        organization_id: Set(organization_id),
        uploader_id: Set(uploader_id),
        object_key: Set(format!("originals/{organization_id}/{id}")),
        filename: Set(input.filename),
        media_type: Set(input.media_type),
        byte_size: Set(input.byte_size as i64),
        state: Set(FileState::Uploading),
        upload_expires_at: Set(expires_at),
        ..Default::default()
    }
    .insert(transaction)
    .await
}

pub async fn reserved_bytes(
    transaction: &DatabaseTransaction,
    organization_id: Uuid,
) -> Result<i64, DbErr> {
    let bytes: Option<i64> = file::Entity::find()
        .select_only()
        .expr_as(
            Expr::col(file::Column::ByteSize)
                .sum()
                .cast_as(sea_orm::sea_query::Alias::new("bigint")),
            "reserved_bytes",
        )
        .filter(file::Column::OrganizationId.eq(organization_id))
        .filter(file::Column::State.ne(FileState::Deleted))
        .into_tuple()
        .one(transaction)
        .await?
        .flatten();
    Ok(bytes.unwrap_or(0))
}

pub async fn find(
    connection: &impl ConnectionTrait,
    file_id: Uuid,
) -> Result<Option<file::Model>, DbErr> {
    file::Entity::find_by_id(file_id).one(connection).await
}

pub async fn reservation_counts(
    transaction: &DatabaseTransaction,
    organization_id: Uuid,
    uploader_id: Uuid,
    since: DateTime<Utc>,
) -> Result<(u64, u64, u64), DbErr> {
    let organization_files =
        file::Entity::find().filter(file::Column::OrganizationId.eq(organization_id));
    let live = organization_files
        .clone()
        .filter(file::Column::State.ne(FileState::Deleted))
        .count(transaction)
        .await?;
    let pending = organization_files
        .filter(file::Column::State.is_in([FileState::Uploading, FileState::Transferring]))
        .count(transaction)
        .await?;
    let recent = file::Entity::find()
        .filter(file::Column::UploaderId.eq(uploader_id))
        .filter(file::Column::CreatedAt.gte(since))
        .count(transaction)
        .await?;
    Ok((live, pending, recent))
}

pub async fn lock(
    transaction: &DatabaseTransaction,
    file_id: Uuid,
) -> Result<Option<file::Model>, DbErr> {
    file::Entity::find_by_id(file_id)
        .lock_exclusive()
        .one(transaction)
        .await
}

pub async fn set_state(
    transaction: &DatabaseTransaction,
    file: file::Model,
    state: FileState,
    now: DateTime<Utc>,
    content_hash: Option<String>,
) -> Result<file::Model, DbErr> {
    let version = file.version + 1;
    let mut file = file.into_active_model();
    file.state = Set(state);
    file.version = Set(version);
    file.updated_at = Set(now);
    file.search_reconciled_at = Set(None);
    if let Some(hash) = content_hash {
        file.content_hash = Set(Some(hash));
    }
    file.update(transaction).await
}

pub async fn list_ready(
    connection: &impl ConnectionTrait,
    organization_id: Uuid,
    page: PageRequest,
) -> Result<Vec<file::Model>, DbErr> {
    let mut query = file::Entity::find()
        .filter(file::Column::OrganizationId.eq(organization_id))
        .filter(file::Column::State.eq(FileState::Ready));
    if let Some(after_id) = page.after_id {
        query = query.filter(file::Column::Id.gt(after_id));
    }
    query
        .order_by_asc(file::Column::Id)
        .limit(page.limit + 1)
        .all(connection)
        .await
}

pub async fn ready_candidates(
    connection: &impl ConnectionTrait,
    organization_id: Uuid,
    candidate_ids: Vec<Uuid>,
) -> Result<Vec<file::Model>, DbErr> {
    file::Entity::find()
        .filter(file::Column::OrganizationId.eq(organization_id))
        .filter(file::Column::State.eq(FileState::Ready))
        .filter(file::Column::Id.is_in(candidate_ids))
        .all(connection)
        .await
}

pub async fn record_search_reconciliation(
    transaction: &DatabaseTransaction,
    file_id: Uuid,
    version: i64,
    now: DateTime<Utc>,
) -> Result<bool, DbErr> {
    Ok(file::Entity::update_many()
        .col_expr(file::Column::SearchReconciledAt, Expr::value(Some(now)))
        .col_expr(
            file::Column::SearchDocumentMayExist,
            Expr::col(file::Column::State).eq(FileState::Ready),
        )
        .filter(file::Column::Id.eq(file_id))
        .filter(file::Column::Version.eq(version))
        .exec(transaction)
        .await?
        .rows_affected
        == 1)
}

/// Mark a ready file as possibly present in the search index before its search job runs.
pub async fn mark_search_document_may_exist(
    transaction: &DatabaseTransaction,
    file_id: Uuid,
) -> Result<(), DbErr> {
    file::Entity::update_many()
        .col_expr(file::Column::SearchDocumentMayExist, Expr::value(true))
        .filter(file::Column::Id.eq(file_id))
        .filter(file::Column::State.eq(FileState::Ready))
        .exec(transaction)
        .await?;
    Ok(())
}

/// Record that the stored original of a deleting or deleted file was removed.
pub async fn mark_cleanup_completed(
    transaction: &DatabaseTransaction,
    file_id: Uuid,
    now: DateTime<Utc>,
) -> Result<(), DbErr> {
    file::Entity::update_many()
        .col_expr(file::Column::CleanupCompletedAt, Expr::value(Some(now)))
        .filter(file::Column::Id.eq(file_id))
        .filter(file::Column::State.is_in([FileState::Deleting, FileState::Deleted]))
        .exec(transaction)
        .await?;
    Ok(())
}

/// Record that a deletion job was registered for the file.
pub async fn mark_cleanup_scheduled(
    transaction: &DatabaseTransaction,
    file_id: Uuid,
    now: DateTime<Utc>,
) -> Result<(), DbErr> {
    file::Entity::update_many()
        .col_expr(file::Column::CleanupScheduledAt, Expr::value(Some(now)))
        .filter(file::Column::Id.eq(file_id))
        .exec(transaction)
        .await?;
    Ok(())
}

/// Cutoffs that make a deleted file's tombstone eligible for removal.
pub struct TombstoneCutoffs {
    pub updated_before: DateTime<Utc>,
    pub upload_expired_before: DateTime<Utc>,
    pub cleanup_completed_after: DateTime<Utc>,
}

/// Delete at most `limit` deleted-file tombstones that have no search document.
pub async fn purge_tombstones(
    transaction: &DatabaseTransaction,
    cutoffs: TombstoneCutoffs,
    limit: u64,
) -> Result<u64, DbErr> {
    let purge = file::Entity::find()
        .select_only()
        .column(file::Column::Id)
        .filter(file::Column::State.eq(FileState::Deleted))
        .filter(file::Column::SearchDocumentMayExist.eq(false))
        .filter(file::Column::UpdatedAt.lt(cutoffs.updated_before))
        .filter(file::Column::UploadExpiresAt.lt(cutoffs.upload_expired_before))
        .filter(file::Column::CleanupCompletedAt.gte(cutoffs.cleanup_completed_after))
        .limit(limit)
        .into_query();
    Ok(file::Entity::delete_many()
        .filter(file::Column::Id.in_subquery(purge))
        .filter(file::Column::State.eq(FileState::Deleted))
        .exec(transaction)
        .await?
        .rows_affected)
}

/// Lock at most `limit` files that need a deletion job. Skip rows that another worker holds.
///
/// A file qualifies when its upload expired at `now` without completion, or when it is
/// deleting or deleted and its cleanup was never scheduled or was scheduled before
/// `rescheduled_before`.
pub async fn lock_cleanup_candidates(
    transaction: &DatabaseTransaction,
    now: DateTime<Utc>,
    rescheduled_before: DateTime<Utc>,
    limit: u64,
) -> Result<Vec<file::Model>, DbErr> {
    file::Entity::find()
        .filter(
            Condition::any()
                .add(
                    Condition::all()
                        .add(
                            file::Column::State
                                .is_in([FileState::Uploading, FileState::Transferring]),
                        )
                        .add(file::Column::UploadExpiresAt.lte(now)),
                )
                .add(
                    Condition::all()
                        .add(file::Column::State.is_in([FileState::Deleting, FileState::Deleted]))
                        .add(
                            Condition::any()
                                .add(file::Column::CleanupScheduledAt.is_null())
                                .add(file::Column::CleanupScheduledAt.lt(rescheduled_before)),
                        ),
                ),
        )
        .order_by_with_nulls(
            file::Column::CleanupScheduledAt,
            Order::Asc,
            NullOrdering::First,
        )
        .order_by_asc(file::Column::Id)
        .limit(limit)
        .lock_with_behavior(LockType::Update, LockBehavior::SkipLocked)
        .all(transaction)
        .await
}

/// Return at most `limit` files with the oldest search reconciliation first.
pub async fn search_repair_candidates(
    connection: &impl ConnectionTrait,
    limit: u64,
) -> Result<Vec<file::Model>, DbErr> {
    file::Entity::find()
        .order_by_with_nulls(
            file::Column::SearchReconciledAt,
            Order::Asc,
            NullOrdering::First,
        )
        .order_by_asc(file::Column::Id)
        .limit(limit)
        .all(connection)
        .await
}
