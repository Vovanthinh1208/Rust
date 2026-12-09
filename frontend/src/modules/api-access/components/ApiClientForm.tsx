import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { TextField } from '@/shared/components';
import { API_SCOPES } from '../api/api-access.api';
import { apiClientFormSchema, type ApiClientFormValues } from '../schemas/api-access.schemas';

export const ApiClientForm = (props: {
  formId: string;
  defaultValues: ApiClientFormValues;
  onSubmit: (values: ApiClientFormValues) => void;
}) => {
  const form = useForm<ApiClientFormValues>({
    resolver: zodResolver(apiClientFormSchema),
    defaultValues: props.defaultValues,
  });
  return (
    <form
      id={props.formId}
      noValidate
      onSubmit={form.handleSubmit(props.onSubmit)}
      className="space-y-4"
    >
      <TextField
        label="Client name"
        autoFocus
        error={form.formState.errors.name?.message}
        {...form.register('name')}
      />
      <Controller
        control={form.control}
        name="scopes"
        render={({ field }) => (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Scopes</legend>
            <p className="text-muted text-xs">
              A client without scopes can call no external operation.
            </p>
            {API_SCOPES.map((scope) => (
              <label key={scope.value} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={field.value.includes(scope.value)}
                  onChange={(event) =>
                    field.onChange(
                      event.target.checked
                        ? [...field.value, scope.value]
                        : field.value.filter((value) => value !== scope.value),
                    )
                  }
                />
                <code className="text-xs">{scope.value}</code>
                <span className="text-muted">{scope.label}</span>
              </label>
            ))}
          </fieldset>
        )}
      />
    </form>
  );
};
