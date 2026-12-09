import { useState } from 'react';
import { Button, ConfirmDialog, useToast } from '@/shared/components';
import { useMemberMutations } from '../hooks/useOrganizations';

/** Owner action on a member row. The API rejects removal of the owner membership. */
export const RemoveMemberButton = (props: {
  organizationId: string;
  accountId: string;
  displayName: string;
}) => {
  const [open, setOpen] = useState(false);
  const { remove } = useMemberMutations(props.organizationId);
  const toast = useToast();
  return (
    <>
      <Button variant="ghost" size="sm" className="text-danger-600" onClick={() => setOpen(true)}>
        Remove
      </Button>
      <ConfirmDialog
        open={open}
        title="Remove member"
        description={`${props.displayName} loses access to this organization.`}
        confirmLabel="Remove"
        pending={remove.isPending}
        error={remove.error}
        onClose={() => {
          remove.reset();
          setOpen(false);
        }}
        onConfirm={() =>
          remove.mutate(props.accountId, {
            onSuccess: () => {
              toast.success('Member removed.');
              setOpen(false);
            },
          })
        }
      />
    </>
  );
};
