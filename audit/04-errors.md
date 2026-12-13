# MODULE 4: ERROR HANDLING & RESILIENCE

Follow the PARENT PROMPT rules (including the plain-language report at the end).

- Global error boundaries, custom 404 (real 404 status), 403, 500 and offline pages. Friendly messages; no stack traces, SQL or file paths ever reach users.
- Consistent API error format: HTTP status, machine-readable code, safe message, request ID. Correct status codes everywhere.
- Every async path handled: try/catch, unhandled promise rejections, timeouts, retries with exponential backoff for transient failures, graceful degradation when a third-party service is down.
- Forms: field-level and form-level errors, input preserved on failure, double-submit protection, optimistic updates with rollback.
- Every data view has loading, empty, error and partial-data states (skeletons without layout shift).
- Server-side validation on every input; never trust the client.
- Structured logging with request IDs; no PII or secrets in logs. Errors sent to monitoring (Sentry or equivalent) with source maps uploaded privately.
- /api/health endpoint checking app and DB. Background jobs and crons have retries, dead-letter handling and failure alerts.
- Fault-injection tests: DB down, slow query, API 500, network offline, expired session, malformed payload, third-party timeout. The app must fail safely and recover.
- In the plain report, describe each failure scenario as "what the user would see when X goes wrong, before and after".
