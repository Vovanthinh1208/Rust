import { Button } from '@/shared/components';
import { useClearLocalSession } from '@/modules/auth';

/** Shown after an operation that revoked every session. The cookie is already cleared. */
export const SignInAgainNotice = (props: { message: string }) => {
  const clearLocalSession = useClearLocalSession();
  return (
    <div role="status" className="bg-warning-50 text-warning-700 space-y-3 rounded-lg p-3 text-sm">
      <p>{props.message}</p>
      <Button size="sm" onClick={clearLocalSession}>
        Sign in again
      </Button>
    </div>
  );
};

/** Displays one-time recovery codes. */
export const RecoveryCodeList = (props: { codes: string[] }) => (
  <div className="space-y-2">
    <p className="text-ink text-sm font-medium">
      Save these recovery codes now. Each works once. They are not shown again.
    </p>
    <ol className="grid grid-cols-2 gap-1 rounded-lg bg-slate-900 p-3 font-mono text-xs text-slate-100">
      {props.codes.map((code) => (
        <li key={code}>{code}</li>
      ))}
    </ol>
  </div>
);
