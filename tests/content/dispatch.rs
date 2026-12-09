use crate::fixture::Fixture;
use jobs::TraceContext;
use sea_orm::TransactionTrait;
use uuid::Uuid;

#[tokio::test]
#[ignore = "requires PostgreSQL; run just test-content"]
async fn unknown_job_kinds_fail_without_retry() -> anyhow::Result<()> {
    let f = Fixture::new(false, false).await?;
    let transaction = f.database.connection.begin().await?;
    jobs::enqueue(
        &transaction,
        Uuid::now_v7(),
        "unregistered.kind",
        &serde_json::json!({}),
        TraceContext::default(),
    )
    .await?;
    transaction.commit().await?;
    let claim = f
        .app
        .queue
        .claim(30, 120)
        .await?
        .ok_or_else(|| anyhow::anyhow!("the registered job was not claimed"))?;
    anyhow::ensure!(claim.kind == "unregistered.kind");
    let failure = kit::job_handler::execute(&f.app, &claim)
        .await
        .err()
        .ok_or_else(|| anyhow::anyhow!("an unknown job kind succeeded"))?;
    anyhow::ensure!(failure.code == "unknown_job_kind" && !failure.retryable);
    f.app
        .queue
        .finish(&claim, Some((failure.code, failure.retryable)))
        .await?;
    f.finish().await
}
