/// A job kind that the worker queue executes.
///
/// The job table stores the wire value. Keep each wire value unchanged: a
/// changed value strands the jobs that are already queued.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum JobKind {
    AuthenticationMail,
    FileDeleteOriginal,
    FileSynchronizeSearch,
    PostSearch,
    ProfileSearch,
    FcmDelivery,
}

impl JobKind {
    pub const ALL: [Self; 6] = [
        Self::AuthenticationMail,
        Self::FileDeleteOriginal,
        Self::FileSynchronizeSearch,
        Self::PostSearch,
        Self::ProfileSearch,
        Self::FcmDelivery,
    ];

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::AuthenticationMail => "identity.send_authentication_mail",
            Self::FileDeleteOriginal => "files.delete_original",
            Self::FileSynchronizeSearch => "files.synchronize_search",
            Self::PostSearch => "posts.search",
            Self::ProfileSearch => "profiles.search",
            Self::FcmDelivery => "notifications.fcm",
        }
    }

    /// Converts a stored wire value. Returns `None` for an unknown kind.
    pub fn from_wire(value: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|kind| kind.as_str() == value)
    }
}

#[cfg(test)]
mod tests {
    use super::JobKind;

    #[test]
    fn wire_values_are_stable_and_round_trip() {
        let wire: Vec<_> = JobKind::ALL.into_iter().map(JobKind::as_str).collect();
        assert_eq!(
            wire,
            [
                "identity.send_authentication_mail",
                "files.delete_original",
                "files.synchronize_search",
                "posts.search",
                "profiles.search",
                "notifications.fcm",
            ]
        );
        for kind in JobKind::ALL {
            assert_eq!(JobKind::from_wire(kind.as_str()), Some(kind));
        }
        assert_eq!(JobKind::from_wire("system.maintenance"), None);
    }
}
