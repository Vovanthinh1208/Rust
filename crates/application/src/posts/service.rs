use super::{
    PostPublication, PostSummary, SavePost,
    entities::post,
    repository::{self, PostRevision},
    types::facts,
    validation,
};
use crate::{
    ApplicationError, ApplicationResult,
    authorization::Action,
    database::database_time,
    files::FileService,
    identity::{AuthenticatedSession, IdentityService},
    notifications::NotificationService,
    organizations::OrganizationService,
    pagination::{ChronologicalPageRequest, ChronologicalPosition, Page},
    posts::PostState,
    search::{SearchIndex, SearchSettings},
};
use jobs::TraceContext;
use sea_orm::{DatabaseConnection, TransactionTrait};
use uuid::Uuid;

#[derive(Clone)]
pub struct PostService {
    pub(super) database: DatabaseConnection,
    pub(super) identity: IdentityService,
    pub(super) organizations: OrganizationService,
    pub(super) search: Option<SearchIndex>,
    files: FileService,
    pub(super) notifications: NotificationService,
}

impl PostService {
    pub fn new(
        database: DatabaseConnection,
        identity: IdentityService,
        organizations: OrganizationService,
        files: FileService,
        notifications: NotificationService,
        search: Option<SearchSettings>,
    ) -> ApplicationResult<Self> {
        Ok(Self {
            database,
            identity,
            organizations,
            files,
            notifications,
            search: search.map(SearchIndex::new).transpose()?,
        })
    }

    #[tracing::instrument(skip_all, fields(account_id = %actor.account_id(), organization_id = %organization_id, request_id = %trace.request_id))]
    pub async fn create_post(
        &self,
        actor: &AuthenticatedSession,
        organization_id: Uuid,
        input: SavePost,
        trace: TraceContext,
    ) -> ApplicationResult<PostSummary> {
        self.validate_input(&input)?;
        if input.expected_version != 0 {
            return Err(ApplicationError::InvalidInput(
                "new posts require version zero",
            ));
        }
        let transaction = self.database.begin().await?;
        let organization = self
            .organizations
            .require_member_in_transaction(&transaction, actor, organization_id)
            .await?;
        let now = database_time(&transaction).await?;
        let row = post::Model {
            id: Uuid::now_v7(),
            organization_id,
            author_id: actor.account_id(),
            title: input.title.trim().into(),
            body: input.body,
            state: input.state.into(),
            version: 1,
            created_at: now,
            updated_at: now,
            search_reconciled_at: None,
        };
        self.identity.authorization.require_post(
            actor.principal,
            Action::CreatePost,
            facts(&row, organization.owner_id),
        )?;
        let row = repository::insert(&transaction, row).await?;
        self.replace_attachments(&transaction, &row, &input.attachment_ids)
            .await?;
        self.enqueue_search(&transaction, row.id, trace).await?;
        self.identity
            .record_resource_security_event(
                &transaction,
                Some(actor.account_id()),
                "post_created",
                "post",
                row.id,
                trace,
            )
            .await?;
        transaction.commit().await?;
        Ok(PostSummary::from_model(row, input.attachment_ids))
    }

    #[tracing::instrument(skip_all, fields(account_id = %actor.account_id(), organization_id = %organization_id, post_id = %post_id, request_id = %trace.request_id))]
    pub async fn update_post(
        &self,
        actor: &AuthenticatedSession,
        organization_id: Uuid,
        post_id: Uuid,
        input: SavePost,
        trace: TraceContext,
    ) -> ApplicationResult<PostSummary> {
        self.validate_input(&input)?;
        let transaction = self.database.begin().await?;
        let organization = self
            .organizations
            .require_member_in_transaction(&transaction, actor, organization_id)
            .await?;
        let current = repository::lock(&transaction, organization_id, post_id)
            .await?
            .filter(|row| row.state != PostState::Deleted)
            .ok_or(ApplicationError::NotFound)?;
        self.require_read(actor, &current, organization.owner_id)?;
        self.identity.authorization.require_post(
            actor.principal,
            Action::EditPost,
            facts(&current, organization.owner_id),
        )?;
        if current.version != input.expected_version {
            return Err(ApplicationError::Conflict);
        }
        let version = current
            .version
            .checked_add(1)
            .ok_or(ApplicationError::Conflict)?;
        let updated_at = database_time(&transaction).await?;
        let row = repository::save_revision(
            &transaction,
            current,
            PostRevision {
                title: input.title.trim().into(),
                body: input.body,
                state: input.state.into(),
                version,
                updated_at,
            },
        )
        .await?;
        self.replace_attachments(&transaction, &row, &input.attachment_ids)
            .await?;
        self.enqueue_search(&transaction, row.id, trace).await?;
        self.identity
            .record_resource_security_event(
                &transaction,
                Some(actor.account_id()),
                "post_updated",
                "post",
                row.id,
                trace,
            )
            .await?;
        transaction.commit().await?;
        Ok(PostSummary::from_model(row, input.attachment_ids))
    }

    pub async fn get_post(
        &self,
        actor: &AuthenticatedSession,
        organization_id: Uuid,
        post_id: Uuid,
    ) -> ApplicationResult<PostSummary> {
        let transaction = self.database.begin().await?;
        let organization = self
            .organizations
            .require_member_in_transaction(&transaction, actor, organization_id)
            .await?;
        let row = repository::lock(&transaction, organization_id, post_id)
            .await?
            .ok_or(ApplicationError::NotFound)?;
        self.require_read(actor, &row, organization.owner_id)?;
        let mut attachments =
            repository::attachments(&transaction, organization_id, vec![post_id]).await?;
        transaction.commit().await?;
        Ok(PostSummary::from_model(
            row,
            attachments.remove(&post_id).unwrap_or_default(),
        ))
    }

    pub async fn list_posts(
        &self,
        actor: &AuthenticatedSession,
        organization_id: Uuid,
        state: PostPublication,
        limit: Option<u64>,
        cursor: Option<&str>,
    ) -> ApplicationResult<Page<PostSummary>> {
        let scope = format!(
            "posts:{organization_id}:{}:{}",
            actor.account_id(),
            state.as_str()
        );
        let page = ChronologicalPageRequest::parse(limit, cursor, &scope)?;
        let transaction = self.database.begin().await?;
        let organization = self
            .organizations
            .require_member_in_transaction(&transaction, actor, organization_id)
            .await?;
        // Only the organization owner lists every draft; other members list their own.
        let author_id = (state == PostPublication::Draft
            && organization.owner_id != actor.account_id())
        .then(|| actor.account_id());
        let rows = repository::list_page(
            &transaction,
            organization_id,
            PostState::from(state),
            author_id,
            &page,
        )
        .await?;
        for row in &rows {
            self.require_read(actor, row, organization.owner_id)?;
        }
        let page = Page::from_chronological_rows(rows, page, &scope, |row| ChronologicalPosition {
            created_at: row.created_at,
            id: row.id,
        });
        let items = self
            .summaries(&transaction, organization_id, page.items)
            .await?;
        transaction.commit().await?;
        Ok(Page {
            items,
            next_cursor: page.next_cursor,
        })
    }

    #[tracing::instrument(skip_all, fields(account_id = %actor.account_id(), post_id = %post_id, request_id = %trace.request_id))]
    pub async fn delete_post(
        &self,
        actor: &AuthenticatedSession,
        organization_id: Uuid,
        post_id: Uuid,
        expected_version: i64,
        trace: TraceContext,
    ) -> ApplicationResult<()> {
        let transaction = self.database.begin().await?;
        let organization = self
            .organizations
            .require_member_in_transaction(&transaction, actor, organization_id)
            .await?;
        let row = repository::lock(&transaction, organization_id, post_id)
            .await?
            .filter(|row| row.state != PostState::Deleted)
            .ok_or(ApplicationError::NotFound)?;
        self.require_read(actor, &row, organization.owner_id)?;
        self.identity.authorization.require_post(
            actor.principal,
            Action::DeletePost,
            facts(&row, organization.owner_id),
        )?;
        if row.version != expected_version {
            return Err(ApplicationError::Conflict);
        }
        let version = row
            .version
            .checked_add(1)
            .ok_or(ApplicationError::Conflict)?;
        let updated_at = database_time(&transaction).await?;
        repository::save_revision(
            &transaction,
            row,
            PostRevision {
                title: String::new(),
                body: String::new(),
                state: PostState::Deleted,
                version,
                updated_at,
            },
        )
        .await?;
        self.enqueue_search(&transaction, post_id, trace).await?;
        self.identity
            .record_resource_security_event(
                &transaction,
                Some(actor.account_id()),
                "post_deleted",
                "post",
                post_id,
                trace,
            )
            .await?;
        transaction.commit().await?;
        Ok(())
    }

    fn validate_input(&self, input: &SavePost) -> ApplicationResult<()> {
        validation::title(&input.title)?;
        validation::body(&input.body)?;
        validation::attachments(&input.attachment_ids)?;
        if input.expected_version < 0 {
            return Err(ApplicationError::InvalidInput("invalid post version"));
        }
        Ok(())
    }

    pub(super) fn require_read(
        &self,
        actor: &AuthenticatedSession,
        row: &post::Model,
        owner_id: Uuid,
    ) -> ApplicationResult<()> {
        match self.identity.authorization.require_post(
            actor.principal,
            Action::ReadPost,
            facts(row, owner_id),
        ) {
            Err(ApplicationError::Forbidden) => Err(ApplicationError::NotFound),
            other => other,
        }
    }

    async fn replace_attachments(
        &self,
        transaction: &sea_orm::DatabaseTransaction,
        row: &post::Model,
        ids: &[Uuid],
    ) -> ApplicationResult<()> {
        self.files
            .require_ready_attachments_in_transaction(transaction, row.organization_id, ids)
            .await?;
        repository::replace_attachments(transaction, row.id, ids).await?;
        Ok(())
    }

    pub(super) async fn summaries(
        &self,
        transaction: &sea_orm::DatabaseTransaction,
        organization_id: Uuid,
        rows: Vec<post::Model>,
    ) -> ApplicationResult<Vec<PostSummary>> {
        let mut attachments = repository::attachments(
            transaction,
            organization_id,
            rows.iter().map(|row| row.id).collect(),
        )
        .await?;
        Ok(rows
            .into_iter()
            .map(|row| {
                let ids = attachments.remove(&row.id).unwrap_or_default();
                PostSummary::from_model(row, ids)
            })
            .collect())
    }
}
