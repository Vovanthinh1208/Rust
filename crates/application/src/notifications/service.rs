use super::fcm::{FcmClient, FcmSettings};
use crate::{ApplicationResult, identity::IdentityService};
use sea_orm::DatabaseConnection;
use std::sync::Arc;

#[derive(Clone)]
pub struct NotificationService {
    pub(super) database: DatabaseConnection,
    pub(super) identity: IdentityService,
    pub(super) fcm: Option<Arc<FcmClient>>,
}
impl NotificationService {
    pub fn new(
        database: DatabaseConnection,
        identity: IdentityService,
        settings: Option<FcmSettings>,
    ) -> ApplicationResult<Self> {
        Ok(Self {
            database,
            identity,
            fcm: settings.map(FcmClient::new).transpose()?.map(Arc::new),
        })
    }
}
