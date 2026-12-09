use super::{
    ProfileSummary, SaveProfile,
    repository::{self, ProfileContent},
    validation,
};
use crate::{
    ApplicationError, ApplicationResult,
    database::database_time,
    identity::{AuthenticatedSession, IdentityService},
    organizations::OrganizationService,
    pagination::{ChronologicalPageRequest, ChronologicalPosition, Page},
    search::{SearchIndex, SearchSettings},
};
use jobs::TraceContext;
use sea_orm::{DatabaseConnection, TransactionTrait};
use uuid::Uuid;

#[derive(Clone)]
pub struct ProfileService {
    pub(super) database: DatabaseConnection,
    pub(super) identity: IdentityService,
    pub(super) organizations: OrganizationService,
    pub(super) search: Option<SearchIndex>,
}

impl ProfileService {
    pub fn new(
        database: DatabaseConnection,
        identity: IdentityService,
        organizations: OrganizationService,
        settings: Option<SearchSettings>,
    ) -> ApplicationResult<Self> {
        Ok(Self {
            database,
            identity,
            organizations,
            search: settings.map(SearchIndex::new).transpose()?,
        })
    }

    pub async fn get_own_profile(
        &self,
        actor: &AuthenticatedSession,
    ) -> ApplicationResult<ProfileSummary> {
        let transaction = self.database.begin().await?;
        self.identity
            .lock_authenticated_account(&transaction, actor, false)
            .await?;
        let profile = repository::for_account(&transaction, actor.account_id())
            .await?
            .ok_or(ApplicationError::NotFound)?;
        transaction.commit().await?;
        Ok(profile.into())
    }

    #[tracing::instrument(skip_all, fields(account_id = %actor.account_id(), request_id = %trace.request_id))]
    pub async fn save_profile(
        &self,
        actor: &AuthenticatedSession,
        input: SaveProfile,
        trace: TraceContext,
    ) -> ApplicationResult<ProfileSummary> {
        validation::display_name(&input.display_name)?;
        validation::bio(&input.bio)?;
        if input.expected_version < 0 {
            return Err(ApplicationError::InvalidInput("invalid profile version"));
        }
        let transaction = self.database.begin().await?;
        self.identity
            .lock_authenticated_account(&transaction, actor, false)
            .await?;
        let now = database_time(&transaction).await?;
        let content = ProfileContent {
            display_name: input.display_name.trim().into(),
            bio: input.bio,
        };
        let profile = match repository::for_account(&transaction, actor.account_id()).await? {
            Some(current) if current.version == input.expected_version => {
                let version = current
                    .version
                    .checked_add(1)
                    .ok_or(ApplicationError::Conflict)?;
                repository::save_revision(&transaction, current, content, version, now).await?
            }
            None if input.expected_version == 0 => {
                repository::insert(&transaction, actor.account_id(), content, now).await?
            }
            _ => return Err(ApplicationError::Conflict),
        };
        if self.search.is_some() {
            super::enqueue_search(&transaction, actor.account_id(), trace).await?;
        }
        transaction.commit().await?;
        Ok(profile.into())
    }

    pub async fn get_user(
        &self,
        actor: &AuthenticatedSession,
        organization_id: Uuid,
        account_id: Uuid,
    ) -> ApplicationResult<ProfileSummary> {
        let transaction = self.database.begin().await?;
        self.organizations
            .require_member_in_transaction(&transaction, actor, organization_id)
            .await?;
        let profile = repository::find_visible(&transaction, organization_id, account_id)
            .await?
            .ok_or(ApplicationError::NotFound)?;
        transaction.commit().await?;
        Ok(profile.into())
    }

    pub async fn list_users(
        &self,
        actor: &AuthenticatedSession,
        organization_id: Uuid,
        limit: Option<u64>,
        cursor: Option<&str>,
    ) -> ApplicationResult<Page<ProfileSummary>> {
        let scope = format!("users:{organization_id}:{}", actor.account_id());
        let page = ChronologicalPageRequest::parse(limit, cursor, &scope)?;
        let transaction = self.database.begin().await?;
        self.organizations
            .require_member_in_transaction(&transaction, actor, organization_id)
            .await?;
        let rows = repository::list_visible_page(&transaction, organization_id, &page).await?;
        let result =
            Page::from_chronological_rows(rows, page, &scope, |row| ChronologicalPosition {
                created_at: row.created_at,
                id: row.id,
            });
        transaction.commit().await?;
        Ok(Page {
            items: result.items.into_iter().map(Into::into).collect(),
            next_cursor: result.next_cursor,
        })
    }
}
