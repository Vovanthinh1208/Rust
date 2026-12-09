use crate::{run, rust_files};
use anyhow::{Context, Result, ensure};
use std::{fs, path::Path, process::Command};

pub fn check() -> Result<()> {
    run(Command::new("cargo").args(["fmt", "--all", "--", "--check"]))?;
    check_boundaries()?;
    check_document_links(Path::new("."))?;
    run(Command::new("cargo").args([
        "clippy",
        "--locked",
        "--workspace",
        "--all-targets",
        "--",
        "-D",
        "warnings",
    ]))?;
    run(Command::new("cargo").args(["test", "--locked", "--workspace"]))?;
    openapi(true)
}

pub fn openapi(check: bool) -> Result<()> {
    let output = Command::new("cargo")
        .args(["run", "--quiet", "--locked", "--bin", "openapi"])
        .output()?;
    ensure!(
        output.status.success(),
        "OpenAPI generation failed: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    let generated: serde_json::Value = serde_json::from_slice(&output.stdout)?;
    let path = "docs/openapi.json";
    if check {
        let saved: serde_json::Value = serde_json::from_slice(
            &fs::read(path).context("run just openapi and commit its output")?,
        )?;
        ensure!(
            saved == generated,
            "OpenAPI changed; run just openapi and review the contract"
        );
    } else {
        fs::write(
            path,
            format!("{}\n", serde_json::to_string_pretty(&generated)?),
        )?;
    }
    Ok(())
}

fn check_boundaries() -> Result<()> {
    let output = Command::new("cargo")
        .args(["metadata", "--locked", "--no-deps", "--format-version", "1"])
        .output()?;
    ensure!(output.status.success(), "cargo metadata failed");
    let metadata: serde_json::Value = serde_json::from_slice(&output.stdout)?;
    for package in metadata["packages"]
        .as_array()
        .context("packages missing")?
    {
        let name = package["name"].as_str().context("package name missing")?;
        for dependency in package["dependencies"]
            .as_array()
            .context("dependencies missing")?
        {
            if dependency["kind"] == "dev" {
                continue;
            }
            let dependency = dependency["name"]
                .as_str()
                .context("dependency name missing")?;
            if matches!(name, "application" | "jobs" | "mail" | "auth-core") {
                ensure!(
                    !matches!(
                        dependency,
                        "axum" | "tower-http" | "kit" | "test-support" | "migration"
                    ),
                    "{name} must not depend on {dependency}"
                );
            }
            if matches!(name, "jobs" | "mail" | "auth-core") {
                ensure!(
                    dependency != "application",
                    "infrastructure must not depend on application services"
                );
            }
        }
    }
    for path in rust_files(Path::new("src/http"))? {
        let source = fs::read_to_string(&path)?;
        ensure!(
            !source.contains("sea_orm") && !source.contains("::entities"),
            "HTTP persistence boundary violated in {}",
            path.display()
        );
    }
    for path in rust_files(Path::new("crates/application/src"))? {
        if is_persistence_module(&path) {
            continue;
        }
        let source = fs::read_to_string(&path)?;
        if let Some(violation) = query_violation(&source) {
            anyhow::bail!(
                "{} uses {violation}; move the query into the feature repository",
                path.display()
            );
        }
    }
    Ok(())
}

/// SeaORM query traits and bulk statements. Without them, a module cannot build or run a query.
const QUERY_TOKENS: &[&str] = &[
    "ActiveModelTrait",
    "EntityTrait",
    "PaginatorTrait",
    "QueryFilter",
    "QueryOrder",
    "QuerySelect",
    "QueryTrait",
    "update_many",
    "delete_many",
    "insert_many",
];

/// Finds a query capability in a non-persistence module.
///
/// A token match also catches aliased and fully qualified trait paths. A glob
/// import brings the query traits into scope without naming them, so the check
/// rejects every SeaORM glob import.
fn query_violation(source: &str) -> Option<String> {
    if let Some(token) = QUERY_TOKENS.iter().find(|token| source.contains(**token)) {
        return Some(format!("`{token}`"));
    }
    source
        .split(';')
        .map(|statement| statement.split_whitespace().collect::<String>())
        .find(|statement| {
            statement
                .find("usesea_orm")
                .is_some_and(|start| statement[start..].contains('*'))
        })
        .map(|_| "a SeaORM glob import".to_owned())
}

/// Repositories own application queries; entities declare the schema they query.
fn is_persistence_module(path: &Path) -> bool {
    path.file_stem().is_some_and(|stem| stem == "repository")
        || path.components().any(|component| {
            let name = component.as_os_str();
            name == "repository" || name == "entities"
        })
}

fn check_document_links(directory: &Path) -> Result<()> {
    for entry in fs::read_dir(directory)? {
        let path = entry?.path();
        if path.is_dir() {
            if directory != Path::new(".")
                || matches!(
                    path.file_name().and_then(|name| name.to_str()),
                    Some("docs" | "memory" | ".envs" | "compose" | "deploy")
                )
            {
                check_document_links(&path)?;
            }
            continue;
        }
        if path.extension().is_none_or(|extension| extension != "md") {
            continue;
        }
        let content = fs::read_to_string(&path)?;
        for link in content
            .split("](")
            .skip(1)
            .filter_map(|rest| rest.split_once(')').map(|(link, _)| link))
        {
            let link = link.split('#').next().unwrap_or_default();
            if link.is_empty() || link.contains("://") || link.starts_with("mailto:") {
                continue;
            }
            ensure!(
                path.parent()
                    .context("document parent missing")?
                    .join(link)
                    .exists(),
                "broken local link in {}: {link}",
                path.display()
            );
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{is_persistence_module, query_violation};
    use std::path::Path;

    #[test]
    fn only_repositories_and_entities_are_persistence_modules() {
        for path in [
            "crates/application/src/posts/repository.rs",
            "crates/application/src/identity/repository/sessions.rs",
            "crates/application/src/files/entities/file.rs",
        ] {
            assert!(is_persistence_module(Path::new(path)), "{path}");
        }
        for path in [
            "crates/application/src/posts/service.rs",
            "crates/application/src/notifications/push.rs",
            "crates/application/src/identity/repository_helpers.rs",
        ] {
            assert!(!is_persistence_module(Path::new(path)), "{path}");
        }
    }

    #[test]
    fn query_capabilities_are_rejected_outside_repositories() {
        for source in [
            "use sea_orm::QueryFilter;",
            "use sea_orm::QueryFilter as Filter;",
            "sea_orm::EntityTrait::find_by_id(id)",
            "use sea_orm::*;",
            "use sea_orm::entity::prelude::*;",
            "pub use sea_orm::{\n    entity::*,\n};",
        ] {
            assert!(query_violation(source).is_some(), "{source}");
        }
        for source in [
            "use sea_orm::{DatabaseConnection, TransactionTrait};",
            "use super::*;",
            "fn area(value: u64) -> u64 {\n    value * value\n}\nuse sea_orm::DbErr;",
            "let values: HashSet<_> = items.iter().collect();",
        ] {
            assert!(query_violation(source).is_none(), "{source}");
        }
    }
}
