mod scope;
pub use scope::ApiScope;
mod admission;
pub mod entities;
mod management;
mod repository;
mod types;
pub mod validation;

use crate::{identity::IdentityService, organizations::OrganizationService};
use sea_orm::DatabaseConnection;

pub use types::{
    ApiAdmission, ApiClientSummary, ApiKeySummary, ExternalOrganization, IssuedApiKey, QuotaStatus,
};

#[derive(Clone)]
pub struct ApiAccessService {
    database: DatabaseConnection,
    identity: IdentityService,
    organizations: OrganizationService,
}
impl ApiAccessService {
    pub fn new(
        database: DatabaseConnection,
        identity: IdentityService,
        organizations: OrganizationService,
    ) -> Self {
        Self {
            database,
            identity,
            organizations,
        }
    }
}
