import type { ApiError } from '@/lib/api';

/** Shows an API error: the message, plus one line per invalid field when the API sends them. */
export function ErrorMessage({ error }: { error: ApiError }) {
  return (
    <div role="alert" className="alert">
      <strong>{error.message}</strong>
      {error.details.length > 0 && (
        <ul>
          {error.details.map((d) => (
            <li key={d.field}>
              {d.field}: {d.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
