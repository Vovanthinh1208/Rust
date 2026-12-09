use super::entities::{api_client, api_key, api_usage};
use crate::{ApplicationResult, api_access::ApiScope, pagination::PageRequest};
use chrono::{DateTime, Duration, Utc};
use sea_orm::{
    ActiveModelTrait, ColumnTrait, ConnectionTrait, DatabaseTransaction, EntityTrait,
    IntoActiveModel, PaginatorTrait, QueryFilter, QueryOrder, QuerySelect, QueryTrait, Set,
    sea_query::LockType,
};
use uuid::Uuid;

pub async fn lock_client(
    transaction: &DatabaseTransaction,
    id: Uuid,
) -> Result<Option<api_client::Model>, sea_orm::DbErr> {
    api_client::Entity::find_by_id(id)
        .lock(LockType::NoKeyUpdate)
        .one(transaction)
        .await
}
pub async fn find_key(
    connection: &impl ConnectionTrait,
    id: Uuid,
) -> Result<Option<api_key::Model>, sea_orm::DbErr> {
    api_key::Entity::find_by_id(id).one(connection).await
}
pub async fn lock_key(
    transaction: &DatabaseTransaction,
    id: Uuid,
) -> Result<Option<api_key::Model>, sea_orm::DbErr> {
    api_key::Entity::find_by_id(id)
        .lock(LockType::NoKeyUpdate)
        .one(transaction)
        .await
}
pub async fn client_count(
    transaction: &DatabaseTransaction,
    organization_id: Uuid,
) -> Result<u64, sea_orm::DbErr> {
    api_client::Entity::find()
        .filter(api_client::Column::OrganizationId.eq(organization_id))
        .count(transaction)
        .await
}
pub async fn key_count(
    transaction: &DatabaseTransaction,
    client_id: Uuid,
) -> Result<u64, sea_orm::DbErr> {
    api_key::Entity::find()
        .filter(api_key::Column::ClientId.eq(client_id))
        .count(transaction)
        .await
}
pub async fn list_clients(
    transaction: &DatabaseTransaction,
    organization_id: Uuid,
    page: PageRequest,
) -> Result<Vec<api_client::Model>, sea_orm::DbErr> {
    let mut query =
        api_client::Entity::find().filter(api_client::Column::OrganizationId.eq(organization_id));
    if let Some(id) = page.after_id {
        query = query.filter(api_client::Column::Id.gt(id));
    }
    query
        .order_by_asc(api_client::Column::Id)
        .limit(page.limit + 1)
        .all(transaction)
        .await
}
pub async fn list_keys(
    transaction: &DatabaseTransaction,
    client_id: Uuid,
    page: PageRequest,
) -> Result<Vec<api_key::Model>, sea_orm::DbErr> {
    let mut query = api_key::Entity::find().filter(api_key::Column::ClientId.eq(client_id));
    if let Some(id) = page.after_id {
        query = query.filter(api_key::Column::Id.gt(id));
    }
    query
        .order_by_asc(api_key::Column::Id)
        .limit(page.limit + 1)
        .all(transaction)
        .await
}
pub async fn cleanup_usage(
    transaction: &DatabaseTransaction,
    days: i64,
    now: DateTime<Utc>,
) -> ApplicationResult<u64> {
    let cutoff = now - Duration::days(days);
    let candidates = api_usage::Entity::find()
        .select_only()
        .column(api_usage::Column::Id)
        .filter(api_usage::Column::AdmittedAt.lt(cutoff))
        .order_by_asc(api_usage::Column::AdmittedAt)
        .order_by_asc(api_usage::Column::Id)
        .limit(1000)
        .into_query();
    Ok(api_usage::Entity::delete_many()
        .filter(api_usage::Column::Id.in_subquery(candidates))
        .filter(api_usage::Column::AdmittedAt.lt(cutoff))
        .exec(transaction)
        .await?
        .rows_affected)
}

pub async fn insert_client(
    transaction: &DatabaseTransaction,
    organization_id: Uuid,
    name: String,
    scopes: &[ApiScope],
) -> Result<api_client::Model, sea_orm::DbErr> {
    api_client::ActiveModel {
        id: Set(Uuid::now_v7()),
        organization_id: Set(organization_id),
        name: Set(name),
        scopes: Set(serde_json::json!(scopes)),
        ..Default::default()
    }
    .insert(transaction)
    .await
}

pub async fn update_client_definition(
    transaction: &DatabaseTransaction,
    client: api_client::Model,
    name: String,
    scopes: &[ApiScope],
) -> Result<api_client::Model, sea_orm::DbErr> {
    let mut updated = client.into_active_model();
    updated.name = Set(name);
    updated.scopes = Set(serde_json::json!(scopes));
    updated.update(transaction).await
}

pub async fn deactivate_client(
    transaction: &DatabaseTransaction,
    client: api_client::Model,
) -> Result<(), sea_orm::DbErr> {
    let mut updated = client.into_active_model();
    updated.active = Set(false);
    updated.update(transaction).await?;
    Ok(())
}

pub async fn set_client_quota(
    transaction: &DatabaseTransaction,
    client: api_client::Model,
    minute_limit: i64,
    month_limit: i64,
) -> Result<(), sea_orm::DbErr> {
    let mut updated = client.into_active_model();
    updated.minute_limit = Set(minute_limit);
    updated.month_limit = Set(month_limit);
    updated.update(transaction).await?;
    Ok(())
}

/// A key to store. The secret itself is never stored; only its hash.
pub struct NewApiKey {
    pub id: Uuid,
    pub client_id: Uuid,
    pub name: String,
    pub secret_hash: String,
    pub expires_at: DateTime<Utc>,
}

pub async fn insert_key(
    transaction: &DatabaseTransaction,
    key: NewApiKey,
) -> Result<api_key::Model, sea_orm::DbErr> {
    api_key::ActiveModel {
        id: Set(key.id),
        client_id: Set(key.client_id),
        name: Set(key.name),
        secret_hash: Set(key.secret_hash),
        expires_at: Set(key.expires_at),
        ..Default::default()
    }
    .insert(transaction)
    .await
}

pub async fn revoke_key(
    transaction: &DatabaseTransaction,
    key: api_key::Model,
    revoked_at: DateTime<Utc>,
) -> Result<(), sea_orm::DbErr> {
    let mut updated = key.into_active_model();
    updated.revoked_at = Set(Some(revoked_at));
    updated.update(transaction).await?;
    Ok(())
}

/// Counters and history for one admitted external request.
pub struct AdmissionCharge {
    pub minute_started_at: DateTime<Utc>,
    pub month_started_at: DateTime<Utc>,
    pub minute_used: i64,
    pub month_used: i64,
    pub key_id: Uuid,
    pub operation: ApiScope,
    pub request_id: Uuid,
    pub admitted_at: DateTime<Utc>,
}

/// Update the shared quota counters and append the admission record in the caller's transaction.
pub async fn record_admission(
    transaction: &DatabaseTransaction,
    client: api_client::Model,
    charge: AdmissionCharge,
) -> Result<(), sea_orm::DbErr> {
    let client_id = client.id;
    let mut updated = client.into_active_model();
    updated.minute_started_at = Set(Some(charge.minute_started_at));
    updated.month_started_at = Set(Some(charge.month_started_at));
    updated.minute_used = Set(charge.minute_used);
    updated.month_used = Set(charge.month_used);
    updated.update(transaction).await?;
    api_usage::ActiveModel {
        id: Set(Uuid::now_v7()),
        client_id: Set(client_id),
        key_id: Set(charge.key_id),
        operation: Set(charge.operation),
        request_id: Set(charge.request_id),
        admitted_at: Set(charge.admitted_at),
    }
    .insert(transaction)
    .await?;
    Ok(())
}
