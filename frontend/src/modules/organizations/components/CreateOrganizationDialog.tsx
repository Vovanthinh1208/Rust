import { useNavigate } from 'react-router';
import { FormDialog, InlineError, useToast } from '@/shared/components';
import { useCreateOrganization } from '../hooks/useOrganizations';
import { OrganizationNameForm } from './OrganizationNameForm';

export const CreateOrganizationDialog = (props: { open: boolean; onClose: () => void }) => {
  const create = useCreateOrganization();
  const toast = useToast();
  const navigate = useNavigate();
  const close = () => {
    create.reset();
    props.onClose();
  };

  return (
    <FormDialog
      open={props.open}
      title="New organization"
      formId="create-organization"
      submitLabel="Create"
      pending={create.isPending}
      onClose={close}
    >
      <div className="space-y-3">
        <OrganizationNameForm
          formId="create-organization"
          onSubmit={(values) =>
            create.mutate(values, {
              onSuccess: (organization) => {
                toast.success('Organization created.');
                close();
                void navigate(`/organizations/${organization.id}`);
              },
            })
          }
        />
        <InlineError error={create.error} />
      </div>
    </FormDialog>
  );
};
