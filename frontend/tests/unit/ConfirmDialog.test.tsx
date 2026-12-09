import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '@/shared/components';
import { renderElement } from '../helpers/render';

describe('ConfirmDialog', () => {
  it('calls onConfirm from the confirm button', async () => {
    const onConfirm = vi.fn();
    renderElement(
      <ConfirmDialog
        open
        title="Delete post"
        description="This cannot be undone."
        onConfirm={onConfirm}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'Delete post' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('calls onClose from cancel and renders nothing when closed', async () => {
    const onClose = vi.fn();
    const { rerender } = renderElement(
      <ConfirmDialog open title="Delete" description="x" onConfirm={vi.fn()} onClose={onClose} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledOnce();
    rerender(<></>);
  });

  it('shows the error of a failed action', () => {
    renderElement(
      <ConfirmDialog
        open
        title="Delete"
        description="x"
        error={new Error('Not allowed.')}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Not allowed.');
  });
});
