import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';

// Every error response has the same shape, so the frontend handles errors in one place:
//   { "error": { "code": "validation_error", "message": "...", "details": [...] } }
type ErrorBody = {
  error: { code: string; message: string; details?: unknown };
};

/** Throw this from a route for an expected failure, e.g. 404 or 409. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

/** Any route nobody matched: JSON 404 instead of Express's default HTML page. */
export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new HttpError(404, 'not_found', `No route for ${req.method} ${req.path}`));
};

// Express recognises an error handler by its 4 arguments. Express 5 also forwards
// errors thrown in async routes here, so routes don't need try/catch.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const { status, body } = toResponse(err);
  if (status >= 500) console.error(err); // 4xx is the client's fault; only log our own failures
  res.status(status).json(body);
};

function toResponse(err: unknown): { status: number; body: ErrorBody } {
  if (err instanceof HttpError) {
    return { status: err.status, body: { error: { code: err.code, message: err.message, details: err.details } } };
  }
  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.map(String).join('.') || '(body)',
      message: issue.message,
    }));
    return { status: 400, body: { error: { code: 'validation_error', message: 'Request is invalid', details } } };
  }
  // Malformed JSON body: express.json() throws a SyntaxError tagged with this type.
  if (isBodyParseError(err)) {
    return { status: 400, body: { error: { code: 'invalid_json', message: 'Request body is not valid JSON' } } };
  }
  // Anything else is a bug or an outage: don't leak internals (SQL, stack) to the client.
  return { status: 500, body: { error: { code: 'internal_error', message: 'Something went wrong' } } };
}

function isBodyParseError(err: unknown): boolean {
  return err instanceof SyntaxError && (err as { type?: unknown }).type === 'entity.parse.failed';
}
