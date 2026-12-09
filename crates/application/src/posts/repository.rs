use super::entities::{comment, post, post_attachment};
use crate::{
    files::{FileState, entities::file},
    pagination::ChronologicalPageRequest,
    posts::PostState,
    search::{SearchCandidate, versioned_candidates},
};
use chrono::{DateTime, Utc};
use sea_orm::{
    ActiveModelTrait, ColumnTrait, Condition, ConnectionTrait, DatabaseTransaction, EntityTrait,
    IntoActiveModel, JoinType, Order, QueryFilter, QueryOrder, QuerySelect, Set,
    sea_query::{LockType, NullOrdering},
};
use std::collections::BTreeMap;
use uuid::Uuid;

pub(super) async fn insert_comment(
    transaction: &DatabaseTransaction,
    post_id: Uuid,
    author_id: Uuid,
    body: String,
    created_at: chrono::DateTime<chrono::Utc>,
) -> Result<comment::Model, sea_orm::DbErr> {
    comment::ActiveModel {
        id: Set(Uuid::now_v7()),
        post_id: Set(post_id),
        author_id: Set(author_id),
        body: Set(body),
        deleted: Set(false),
        version: Set(1),
        created_at: Set(created_at),
    }
    .insert(transaction)
    .await
}

pub(super) async fn list_comments(
    connection: &impl ConnectionTrait,
    post_id: Uuid,
    page: &ChronologicalPageRequest,
) -> Result<Vec<comment::Model>, sea_orm::DbErr> {
    comment::Entity::find()
        .filter(comment::Column::PostId.eq(post_id))
        .filter(comment::Column::Deleted.eq(false))
        .filter(page.condition(comment::Column::CreatedAt, comment::Column::Id))
        .order_by_desc(comment::Column::CreatedAt)
        .order_by_desc(comment::Column::Id)
        .limit(page.limit + 1)
        .all(connection)
        .await
}

pub(super) async fn lock_comment(
    transaction: &DatabaseTransaction,
    post_id: Uuid,
    comment_id: Uuid,
) -> Result<Option<comment::Model>, sea_orm::DbErr> {
    comment::Entity::find_by_id(comment_id)
        .filter(comment::Column::PostId.eq(post_id))
        .filter(comment::Column::Deleted.eq(false))
        .lock(LockType::NoKeyUpdate)
        .one(transaction)
        .await
}

pub(super) async fn tombstone_comment(
    transaction: &DatabaseTransaction,
    comment: comment::Model,
    next_version: i64,
) -> Result<(), sea_orm::DbErr> {
    let mut updated = comment.into_active_model();
    updated.deleted = Set(true);
    updated.body = Set(String::new());
    updated.version = Set(next_version);
    updated.update(transaction).await?;
    Ok(())
}

pub(crate) fn published_condition() -> Condition {
    Condition::all().add(post::Column::State.eq(PostState::Published))
}

pub(super) async fn lock(
    transaction: &DatabaseTransaction,
    organization_id: Uuid,
    post_id: Uuid,
) -> Result<Option<post::Model>, sea_orm::DbErr> {
    post::Entity::find_by_id(post_id)
        .filter(post::Column::OrganizationId.eq(organization_id))
        .lock(LockType::NoKeyUpdate)
        .one(transaction)
        .await
}

pub(super) async fn attachments(
    connection: &impl ConnectionTrait,
    organization_id: Uuid,
    post_ids: Vec<Uuid>,
) -> Result<BTreeMap<Uuid, Vec<Uuid>>, sea_orm::DbErr> {
    let rows = post_attachment::Entity::find()
        .join(
            JoinType::InnerJoin,
            post_attachment::Entity::belongs_to(file::Entity)
                .from(post_attachment::Column::FileId)
                .to(file::Column::Id)
                .into(),
        )
        .filter(post_attachment::Column::PostId.is_in(post_ids))
        .filter(file::Column::OrganizationId.eq(organization_id))
        .filter(file::Column::State.eq(FileState::Ready))
        .order_by_asc(post_attachment::Column::FileId)
        .all(connection)
        .await?;
    let mut attachments = BTreeMap::<Uuid, Vec<Uuid>>::new();
    for row in rows {
        attachments
            .entry(row.post_id)
            .or_default()
            .push(row.file_id);
    }
    Ok(attachments)
}

pub(super) async fn insert(
    transaction: &DatabaseTransaction,
    row: post::Model,
) -> Result<post::Model, sea_orm::DbErr> {
    row.into_active_model().insert(transaction).await
}

/// Content and metadata that replace the current post revision.
pub(super) struct PostRevision {
    pub title: String,
    pub body: String,
    pub state: PostState,
    pub version: i64,
    pub updated_at: DateTime<Utc>,
}

pub(super) async fn save_revision(
    transaction: &DatabaseTransaction,
    current: post::Model,
    revision: PostRevision,
) -> Result<post::Model, sea_orm::DbErr> {
    let mut updated = current.into_active_model();
    updated.title = Set(revision.title);
    updated.body = Set(revision.body);
    updated.state = Set(revision.state);
    updated.version = Set(revision.version);
    updated.updated_at = Set(revision.updated_at);
    updated.update(transaction).await
}

/// Return one chronological page of posts in `state`, optionally limited to one author.
pub(super) async fn list_page(
    connection: &impl ConnectionTrait,
    organization_id: Uuid,
    state: PostState,
    author_id: Option<Uuid>,
    page: &ChronologicalPageRequest,
) -> Result<Vec<post::Model>, sea_orm::DbErr> {
    let mut query = post::Entity::find()
        .filter(post::Column::OrganizationId.eq(organization_id))
        .filter(post::Column::State.eq(state));
    if let Some(author_id) = author_id {
        query = query.filter(post::Column::AuthorId.eq(author_id));
    }
    query
        .filter(page.condition(post::Column::CreatedAt, post::Column::Id))
        .order_by_desc(post::Column::CreatedAt)
        .order_by_desc(post::Column::Id)
        .limit(page.limit + 1)
        .all(connection)
        .await
}

/// Return one chronological page of published posts.
pub(super) async fn list_published_page(
    connection: &impl ConnectionTrait,
    organization_id: Uuid,
    page: &ChronologicalPageRequest,
) -> Result<Vec<post::Model>, sea_orm::DbErr> {
    post::Entity::find()
        .filter(post::Column::OrganizationId.eq(organization_id))
        .filter(published_condition())
        .filter(page.condition(post::Column::CreatedAt, post::Column::Id))
        .order_by_desc(post::Column::CreatedAt)
        .order_by_desc(post::Column::Id)
        .limit(page.limit + 1)
        .all(connection)
        .await
}

/// Return published posts whose ID and version match a search hit.
pub(super) async fn find_published_hits(
    connection: &impl ConnectionTrait,
    organization_id: Uuid,
    hits: &[SearchCandidate],
) -> Result<Vec<post::Model>, sea_orm::DbErr> {
    post::Entity::find()
        .filter(post::Column::OrganizationId.eq(organization_id))
        .filter(published_condition())
        .filter(versioned_candidates(
            hits,
            post::Column::Id,
            post::Column::Version,
        ))
        .all(connection)
        .await
}

pub(crate) async fn find(
    connection: &impl ConnectionTrait,
    post_id: Uuid,
) -> Result<Option<post::Model>, sea_orm::DbErr> {
    post::Entity::find_by_id(post_id).one(connection).await
}

/// Lock a post by ID for a worker that has no organization context.
pub(super) async fn lock_by_id(
    transaction: &DatabaseTransaction,
    post_id: Uuid,
) -> Result<Option<post::Model>, sea_orm::DbErr> {
    post::Entity::find_by_id(post_id)
        .lock(LockType::NoKeyUpdate)
        .one(transaction)
        .await
}

pub(super) async fn record_search_reconciliation(
    transaction: &DatabaseTransaction,
    current: post::Model,
    reconciled_at: DateTime<Utc>,
) -> Result<(), sea_orm::DbErr> {
    let mut updated = current.into_active_model();
    updated.search_reconciled_at = Set(Some(reconciled_at));
    updated.update(transaction).await?;
    Ok(())
}

/// Return at most `limit` posts with the oldest search reconciliation first.
pub(super) async fn search_repair_candidates(
    connection: &impl ConnectionTrait,
    limit: u64,
) -> Result<Vec<post::Model>, sea_orm::DbErr> {
    post::Entity::find()
        .order_by_with_nulls(
            post::Column::SearchReconciledAt,
            Order::Asc,
            NullOrdering::First,
        )
        .order_by_asc(post::Column::Id)
        .limit(limit)
        .all(connection)
        .await
}

pub(super) async fn replace_attachments(
    transaction: &DatabaseTransaction,
    post_id: Uuid,
    file_ids: &[Uuid],
) -> Result<(), sea_orm::DbErr> {
    post_attachment::Entity::delete_many()
        .filter(post_attachment::Column::PostId.eq(post_id))
        .exec(transaction)
        .await?;
    for file_id in file_ids {
        post_attachment::ActiveModel {
            id: Set(Uuid::now_v7()),
            post_id: Set(post_id),
            file_id: Set(*file_id),
        }
        .insert(transaction)
        .await?;
    }
    Ok(())
}
