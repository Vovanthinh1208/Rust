use super::super::entities::{audit_event, rate_limit, recovery_code};
use chrono::{DateTime, Utc};
use sea_orm::{
    ActiveModelTrait, ColumnTrait, DatabaseTransaction, DbErr, EntityTrait, ExprTrait, QueryFilter,
    QueryOrder, QuerySelect, QueryTrait, Set,
    sea_query::{Expr, Func, OnConflict},
};
use uuid::Uuid;

pub async fn consume_rate_limit(
    transaction: &DatabaseTransaction,
    key: String,
    expires_at: DateTime<Utc>,
) -> Result<i32, DbErr> {
    let expired = Expr::col((rate_limit::Entity, rate_limit::Column::ExpiresAt))
        .lte(Func::cust("clock_timestamp"));
    let record = rate_limit::Entity::insert(rate_limit::ActiveModel {
        id: Set(Uuid::now_v7()),
        key: Set(key),
        attempts: Set(1),
        expires_at: Set(expires_at),
    })
    .on_conflict(
        OnConflict::column(rate_limit::Column::Key)
            .value(
                rate_limit::Column::Attempts,
                Expr::case(expired.clone(), 1).finally(Func::cust("least").args([
                    Expr::col((rate_limit::Entity, rate_limit::Column::Attempts)).add(1),
                    // A shared ceiling must exceed every supported per-instance budget.
                    Expr::value(crate::config::MAX_AUTHENTICATION_ATTEMPTS_PER_MINUTE + 1),
                ])),
            )
            .value(
                rate_limit::Column::ExpiresAt,
                Expr::case(expired, expires_at).finally(Expr::col((
                    rate_limit::Entity,
                    rate_limit::Column::ExpiresAt,
                ))),
            )
            .to_owned(),
    )
    .exec_with_returning(transaction)
    .await?;
    Ok(record.attempts)
}
pub async fn append_audit(
    transaction: &DatabaseTransaction,
    account_id: Option<Uuid>,
    event: &'static str,
    request_id: Uuid,
) -> Result<(), DbErr> {
    audit_event::ActiveModel {
        id: Set(Uuid::now_v7()),
        account_id: Set(account_id),
        event: Set(event.into()),
        request_id: Set(request_id),
        ..Default::default()
    }
    .insert(transaction)
    .await?;
    Ok(())
}
/// Append an audit event about a specific resource, such as a post.
pub async fn append_resource_audit(
    transaction: &DatabaseTransaction,
    account_id: Option<Uuid>,
    event: &'static str,
    resource_type: &'static str,
    resource_id: Uuid,
    request_id: Uuid,
) -> Result<(), DbErr> {
    audit_event::ActiveModel {
        id: Set(Uuid::now_v7()),
        account_id: Set(account_id),
        event: Set(event.into()),
        resource_type: Set(Some(resource_type.into())),
        resource_id: Set(Some(resource_id)),
        request_id: Set(request_id),
        ..Default::default()
    }
    .insert(transaction)
    .await?;
    Ok(())
}
pub async fn replace_recovery_codes(
    transaction: &DatabaseTransaction,
    account_id: Uuid,
    hashes: Vec<String>,
) -> Result<(), DbErr> {
    recovery_code::Entity::delete_many()
        .filter(recovery_code::Column::AccountId.eq(account_id))
        .exec(transaction)
        .await?;
    if !hashes.is_empty() {
        recovery_code::Entity::insert_many(hashes.into_iter().map(|code_hash| {
            recovery_code::ActiveModel {
                id: Set(Uuid::now_v7()),
                account_id: Set(account_id),
                code_hash: Set(code_hash),
            }
        }))
        .exec(transaction)
        .await?;
    }
    Ok(())
}
pub async fn consume_recovery_code(
    transaction: &DatabaseTransaction,
    account_id: Uuid,
    code_hash: &str,
) -> Result<bool, DbErr> {
    Ok(recovery_code::Entity::delete_many()
        .filter(recovery_code::Column::AccountId.eq(account_id))
        .filter(recovery_code::Column::CodeHash.eq(code_hash))
        .exec(transaction)
        .await?
        .rows_affected
        == 1)
}

/// Delete at most `limit` audit events created before `cutoff`, oldest first.
pub async fn delete_audit_events_before(
    transaction: &DatabaseTransaction,
    cutoff: DateTime<Utc>,
    limit: u64,
) -> Result<u64, DbErr> {
    let expired = audit_event::Entity::find()
        .select_only()
        .column(audit_event::Column::Id)
        .filter(audit_event::Column::CreatedAt.lt(cutoff))
        .order_by_asc(audit_event::Column::CreatedAt)
        .order_by_asc(audit_event::Column::Id)
        .limit(limit)
        .into_query();
    Ok(audit_event::Entity::delete_many()
        .filter(audit_event::Column::Id.in_subquery(expired))
        .filter(audit_event::Column::CreatedAt.lt(cutoff))
        .exec(transaction)
        .await?
        .rows_affected)
}

/// Delete at most `limit` rate-limit windows that expired at `now`.
pub async fn delete_expired_rate_limits(
    transaction: &DatabaseTransaction,
    now: DateTime<Utc>,
    limit: u64,
) -> Result<u64, DbErr> {
    let expired = rate_limit::Entity::find()
        .select_only()
        .column(rate_limit::Column::Id)
        .filter(rate_limit::Column::ExpiresAt.lte(now))
        .limit(limit)
        .into_query();
    Ok(rate_limit::Entity::delete_many()
        .filter(rate_limit::Column::Id.in_subquery(expired))
        // Recheck after waiting for a concurrent attempt that renewed the window.
        .filter(Expr::col(rate_limit::Column::ExpiresAt).lte(Func::cust("clock_timestamp")))
        .exec(transaction)
        .await?
        .rows_affected)
}
