import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useClearLocalSession } from '@/modules/auth';
import { Button, ConfirmDialog, SectionCard } from '@/shared/components';
import { accountApi } from '../api/account.api';

export const DeactivateAccountCard = () => {
  const [open, setOpen] = useState(false);
  const clearLocalSession = useClearLocalSession();
  const deactivate = useMutation({
    mutationFn: accountApi.deactivate,
    onSuccess: clearLocalSession,
  });
  return (
    <SectionCard
      title="Deactivate account"
      description="You can no longer sign in. Organization ownership is not transferred."
    >
      <Button variant="danger" onClick={() => setOpen(true)}>
        Deactivate account
      </Button>
      <ConfirmDialog
        open={open}
        title="Deactivate your account?"
        description="Every session ends and you cannot sign in again."
        confirmLabel="Deactivate"
        pending={deactivate.isPending}
        error={deactivate.error}
        onClose={() => setOpen(false)}
        onConfirm={() => deactivate.mutate()}
      />
    </SectionCard>
  );
};
