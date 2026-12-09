use super::{IdentityService, repository::security};
use crate::ApplicationResult;
use jobs::TraceContext;
use sea_orm::DatabaseTransaction;
use uuid::Uuid;

impl IdentityService {
    pub(crate) async fn record_resource_security_event(
        &self,
        transaction: &DatabaseTransaction,
        actor_id: Option<Uuid>,
        event: &'static str,
        resource_type: &'static str,
        resource_id: Uuid,
        trace: TraceContext,
    ) -> ApplicationResult<()> {
        security::append_resource_audit(
            transaction,
            actor_id,
            event,
            resource_type,
            resource_id,
            trace.request_id,
        )
        .await?;
        Ok(())
    }
}
