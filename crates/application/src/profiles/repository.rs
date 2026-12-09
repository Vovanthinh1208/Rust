use super::entities::profile;
use crate::{
    identity::entities::account,
    organizations::entities::membership,
    pagination::ChronologicalPageRequest,
    search::{SearchCandidate, versioned_candidates},
};
use chrono::{DateTime, Utc};
use sea_orm::{
    ActiveModelTrait, ColumnTrait, ConnectionTrait, DatabaseTransaction, DbErr, EntityTrait,
    IntoActiveModel, JoinType, Order, QueryFilter, QueryOrder, QuerySelect, Select, Set,
    sea_query::{LockType, NullOrdering},
};
use uuid::Uuid;

fn visible_in_organization(organization_id: Uuid) -> Select<profile::Entity> {
    profile::Entity::find()
        .join(
            JoinType::InnerJoin,
            profile::Entity::belongs_to(account::Entity)
                .from(profile::Column::AccountId)
                .to(account::Column::Id)
                .into(),
        )
        .join(
            JoinType::InnerJoin,
            profile::Entity::belongs_to(membership::Entity)
                .from(profile::Column::AccountId)
                .to(membership::Column::AccountId)
                .into(),
        )
        .filter(account::Column::Active.eq(true))
        .filter(account::Column::Verified.eq(true))
        .filter(membership::Column::OrganizationId.eq(organization_id))
}

pub(super) async fn for_account(
    connection: &impl ConnectionTrait,
    account_id: Uuid,
) -> Result<Option<profile::Model>, sea_orm::DbErr> {
    profile::Entity::find()
        .filter(profile::Column::AccountId.eq(account_id))
        .one(connection)
        .await
}

pub(super) async fn organization_ids(
    connection: &impl ConnectionTrait,
    account_id: Uuid,
) -> Result<Vec<Uuid>, sea_orm::DbErr> {
    membership::Entity::find()
        .select_only()
        .column(membership::Column::OrganizationId)
        .filter(membership::Column::AccountId.eq(account_id))
        .order_by_asc(membership::Column::OrganizationId)
        .into_tuple()
        .all(connection)
        .await
}

pub(super) async fn active(
    connection: &impl ConnectionTrait,
    account_id: Uuid,
) -> Result<bool, sea_orm::DbErr> {
    Ok(account::Entity::find_by_id(account_id)
        .filter(account::Column::Active.eq(true))
        .filter(account::Column::Verified.eq(true))
        .one(connection)
        .await?
        .is_some())
}

/// Return the profile of `account_id` when it is visible in the organization.
pub(super) async fn find_visible(
    connection: &impl ConnectionTrait,
    organization_id: Uuid,
    account_id: Uuid,
) -> Result<Option<profile::Model>, DbErr> {
    visible_in_organization(organization_id)
        .filter(profile::Column::AccountId.eq(account_id))
        .one(connection)
        .await
}

/// Return one chronological page of profiles visible in the organization.
pub(super) async fn list_visible_page(
    connection: &impl ConnectionTrait,
    organization_id: Uuid,
    page: &ChronologicalPageRequest,
) -> Result<Vec<profile::Model>, DbErr> {
    visible_in_organization(organization_id)
        .filter(page.condition(
            (profile::Entity, profile::Column::CreatedAt),
            (profile::Entity, profile::Column::Id),
        ))
        .order_by_desc(profile::Column::CreatedAt)
        .order_by_desc(profile::Column::Id)
        .limit(page.limit + 1)
        .all(connection)
        .await
}

/// Return visible profiles whose ID and version match a search hit.
pub(super) async fn find_visible_hits(
    connection: &impl ConnectionTrait,
    organization_id: Uuid,
    hits: &[SearchCandidate],
) -> Result<Vec<profile::Model>, DbErr> {
    visible_in_organization(organization_id)
        .filter(versioned_candidates(
            hits,
            (profile::Entity, profile::Column::Id),
            (profile::Entity, profile::Column::Version),
        ))
        .all(connection)
        .await
}

/// Profile content written by its owner.
pub(super) struct ProfileContent {
    pub display_name: String,
    pub bio: String,
}

pub(super) async fn insert(
    transaction: &DatabaseTransaction,
    account_id: Uuid,
    content: ProfileContent,
    now: DateTime<Utc>,
) -> Result<profile::Model, DbErr> {
    profile::ActiveModel {
        id: Set(Uuid::now_v7()),
        account_id: Set(account_id),
        display_name: Set(content.display_name),
        bio: Set(content.bio),
        version: Set(1),
        created_at: Set(now),
        updated_at: Set(now),
        ..Default::default()
    }
    .insert(transaction)
    .await
}

pub(super) async fn save_revision(
    transaction: &DatabaseTransaction,
    current: profile::Model,
    content: ProfileContent,
    version: i64,
    updated_at: DateTime<Utc>,
) -> Result<profile::Model, DbErr> {
    let mut updated = current.into_active_model();
    updated.display_name = Set(content.display_name);
    updated.bio = Set(content.bio);
    updated.version = Set(version);
    updated.updated_at = Set(updated_at);
    updated.update(transaction).await
}

pub(super) async fn lock(
    transaction: &DatabaseTransaction,
    profile_id: Uuid,
) -> Result<Option<profile::Model>, DbErr> {
    profile::Entity::find_by_id(profile_id)
        .lock(LockType::NoKeyUpdate)
        .one(transaction)
        .await
}

pub(super) async fn record_search_reconciliation(
    transaction: &DatabaseTransaction,
    current: profile::Model,
    reconciled_at: DateTime<Utc>,
) -> Result<(), DbErr> {
    let mut updated = current.into_active_model();
    updated.search_reconciled_at = Set(Some(reconciled_at));
    updated.update(transaction).await?;
    Ok(())
}

/// Return at most `limit` profiles with the oldest search reconciliation first.
pub(super) async fn search_repair_candidates(
    connection: &impl ConnectionTrait,
    limit: u64,
) -> Result<Vec<profile::Model>, DbErr> {
    profile::Entity::find()
        .order_by_with_nulls(
            profile::Column::SearchReconciledAt,
            Order::Asc,
            NullOrdering::First,
        )
        .order_by_asc(profile::Column::Id)
        .limit(limit)
        .all(connection)
        .await
}
