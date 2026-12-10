import { Pencil, UserPlus } from 'lucide-react';
import { useState } from 'react';
import {
  Button,
  FormDialog,
  InlineError,
  PageHeader,
  SectionCard,
  useToast,
} from '@/shared/components';
import { AddMemberDialog } from '../components/AddMemberDialog';
import { OrganizationNameForm } from '../components/OrganizationNameForm';
import { useCurrentOrganization, useRenameOrganization } from '../hooks/useOrganizations';

export const OrganizationOverviewPage = () => {
  const { organization, permissions } = useCurrentOrganization();
  const rename = useRenameOrganization(organization.id);
  const toast = useToast();
  const [renaming, setRenaming] = useState(false);
  const [addingMember, setAddingMember] = useState(false);

  const closeRename = () => {
    rename.reset();
    setRenaming(false);
  };

  return (
    <>
      <PageHeader
        title={organization.name}
        breadcrumb={[
          { label: 'Organizations', to: '/organizations' },
          { label: organization.name },
        ]}
        actions={
          <>
            {permissions.canManageMembers && (
              <Button variant="secondary" onClick={() => setAddingMember(true)}>
                <UserPlus className="size-4" aria-hidden /> Add member
              </Button>
            )}
            {permissions.canRename && (
              <Button variant="secondary" onClick={() => setRenaming(true)}>
                <Pencil className="size-4" aria-hidden /> Rename
              </Button>
            )}
          </>
        }
      />
      <SectionCard title="Details">
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">Organization ID</dt>
            <dd className="mt-1 font-mono text-xs break-all">{organization.id}</dd>
          </div>
          <div>
            <dt className="text-muted">Owner account ID</dt>
            <dd className="mt-1 font-mono text-xs break-all">{organization.owner_id}</dd>
          </div>
          <div>
            <dt className="text-muted">Your role</dt>
            <dd className="mt-1">
              {permissions.role === 'owner'
                ? 'Owner: you manage members, API clients, and all content.'
                : 'Member: you read published posts and contribute content.'}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Version</dt>
            <dd className="mt-1">{organization.version}</dd>
          </div>
        </dl>
      </SectionCard>

      <FormDialog
        open={renaming}
        title="Rename organization"
        formId="rename-organization"
        submitLabel="Save"
        pending={rename.isPending}
        onClose={closeRename}
      >
        <div className="space-y-3">
          <OrganizationNameForm
            formId="rename-organization"
            defaultName={organization.name}
            onSubmit={(values) =>
              rename.mutate(
                { name: values.name, expected_version: organization.version },
                {
                  onSuccess: () => {
                    toast.success('Organization renamed.');
                    closeRename();
                  },
                },
              )
            }
          />
          <InlineError error={rename.error} />
        </div>
      </FormDialog>
      <AddMemberDialog
        organizationId={organization.id}
        open={addingMember}
        onClose={() => setAddingMember(false)}
      />
    </>
  );
};
