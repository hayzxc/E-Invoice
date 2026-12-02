# Engineering Rules for AI Agents

These rules apply to every change in this repository. They are mandatory unless a more specific, documented repository constraint requires otherwise. Preserve the existing architecture and conventions; do not invent a new stack or pattern without a concrete reason.

## 1. Engineering Standard

Optimize for **correctness, security, maintainability, readability, and measured performance**. Prefer simple, expressive, efficient code over clever code that is difficult to understand. “Clever” means removing unnecessary work and complexity, not compressing logic or obscuring intent.

The goal is the smallest complete change that solves the actual problem. Do not create code, files, layers, abstractions, dependencies, APIs, configuration, comments, or tests without a clear purpose.

## 2. Mandatory Think-Before-Code Gate

Before editing:

1. Inspect the relevant source files, call sites, tests, package manifests, TypeScript configuration, ESLint configuration, and existing patterns. Read the repository's actual scripts; never guess command names.
2. Trace the existing data flow and identify where the behavior belongs. Reuse an existing service, repository, schema, component, utility, or API when it is suitable.
3. Identify the smallest change that solves the requirement. Check whether the requested behavior already exists before adding another implementation.
4. Check every proposed import, variable, function, state value, effect, API call, dependency, database query, abstraction, and file: does it directly contribute to the requirement? If not, do not add it.
5. Consider failure paths, authorization, input trust, concurrency, data consistency, performance, and test coverage before implementation.

For non-trivial work, briefly state the implementation plan and important assumptions. For small, clear fixes, work directly. Do not ask questions when the repository provides enough evidence to make a safe decision. When a genuinely blocking ambiguity exists, ask only what is necessary rather than guessing about security, data loss, or product behavior.

## 3. Code Necessity and Readability

- Every line must earn its place. Remove unused imports, variables, parameters, exports, branches, state, effects, dependencies, and unreachable code introduced by your change.
- Never add speculative features, placeholder implementations, fake data in production paths, dead code, duplicate helpers, or abstractions for hypothetical future requirements.
- Do not add a wrapper, hook, service, repository, factory, class, or utility merely to shorten a call site. Add an abstraction when it creates a real boundary, removes meaningful duplication, or makes complex behavior easier to test and understand.
- Prefer explicit names and straightforward control flow. Use early returns when they improve clarity. Avoid nested ternaries, clever coercions, dense one-liners, unexplained boolean flags, and oversized functions.
- Keep functions focused. Split code when the extracted unit has a meaningful name, responsibility, reuse, or test boundary—not simply to reduce line count.
- Avoid premature optimization. First remove obvious waste; use profiling, query plans, or measurements before introducing complex performance machinery.
- Preserve existing public interfaces unless the requirement calls for a deliberate, compatible change. Do not perform unrelated refactors or broad formatting churn.
- Do not create a new API endpoint when an existing endpoint or server-side service can correctly serve the use case. Do not make an HTTP request from server code to another route in the same application; call the shared service/use-case layer directly.

## 4. TypeScript and ESLint (Strict)

- Treat TypeScript strictness and ESLint as required quality gates, not optional suggestions. Follow the repository's `tsconfig` and ESLint configuration; do not weaken either to make a change pass.
- Do not use `any`. Prefer a precise type; use `unknown` at untrusted boundaries and narrow it before use.
- Avoid unsafe casts, non-null assertions (`!`), `@ts-ignore`, and broad ESLint disables. Fix the underlying typing problem. If an exception is unavoidable, keep it local and explain the specific invariant that makes it safe.
- Do not suppress lint rules just to silence a warning. Never add file-wide or project-wide disable directives for convenience. Any necessary suppression must be the narrowest possible and have a concise reason.
- Let TypeScript infer obvious local types. Explicitly type public contracts, exported APIs, complex boundaries, and values where the type is not obvious or inference is too broad.
- Use discriminated unions and exhaustive handling for meaningful state variants. Avoid optional properties and boolean combinations that permit invalid states when a union can express the valid states.
- Avoid duplicate types that represent the same domain concept. Derive types from the canonical schema or source of truth when practical.
- Keep imports minimal. Do not import a module for a value that can be safely and clearly derived locally. Remove unused imports and avoid barrel imports that create unnecessary bundle or dependency coupling.
- Do not add dependencies for functionality already available in the platform or installed stack. A new dependency requires a concrete need and a brief risk/maintenance justification.
- Do not change ESLint rules, TypeScript strictness, or formatting configuration without an explicit requirement.

## 5. Comments and Documentation

- **Do not write comments that merely restate the code.** Avoid obvious comments, redundant section labels, narrations of each step, and comments added only to make code look documented.
- Prefer code that explains itself through names, types, and structure.
- Add a comment only when it explains a non-obvious reason, invariant, security constraint, workaround, external behavior, or business rule that cannot be made clear in the code itself.
- Do not leave TODO/FIXME comments unless they describe a real, actionable follow-up with enough context. Do not use TODOs as a substitute for completing the requested work.
- Keep required API documentation and language/linter-mandated documentation (for example, exported Go declarations when required by the project's lint rules). Such documentation must communicate the contract, not repeat the identifier.

## 6. Security-First Rules

Assume all client input, request headers, query parameters, cookies, uploaded files, webhooks, external API responses, and persisted user-controlled values are untrusted.

- Enforce authentication and authorization on the server for every protected operation. Check resource ownership and tenant/organization scope on every read, write, update, delete, export, and background operation. Hiding a UI control is not authorization.
- Deny access by default. Never trust client-provided user IDs, roles, permissions, prices, ownership, tenant IDs, or security-sensitive flags. Derive identity and permissions from a verified server-side session/token and authoritative data.
- Validate and normalize untrusted input at the boundary with Zod (TypeScript) or the repository's established validator. Validate path params, query params, request bodies, environment variables, and external payloads. Do not assume TypeScript types validate runtime input.
- Use parameterized SQL and safe ORM query APIs. Never concatenate untrusted values into SQL, shell commands, file paths, HTML, or dynamic code.
- Prevent XSS with framework-safe rendering and context-appropriate output encoding. Do not use unsafe HTML injection APIs unless there is a reviewed, sanitized requirement.
- For cookie-based authentication, use `HttpOnly`, `Secure` in production, and an appropriate `SameSite` policy; implement CSRF protection appropriate to the application's architecture. Do not treat CORS as CSRF protection.
- Apply rate limits and abuse controls to authentication, password reset, OTP, sensitive mutations, expensive endpoints, and public resource creation. Avoid account enumeration in authentication and recovery flows.
- Store passwords using a well-maintained password-hashing algorithm and library with appropriate parameters. Never store plaintext passwords or invent cryptography. Use cryptographically secure randomness for tokens and secrets.
- Protect against SSRF: restrict destinations/protocols, validate resolved addresses where relevant, handle redirects safely, and never fetch arbitrary user-provided URLs without controls.
- Validate file size, type, content, and storage permissions for uploads. Do not trust filename extensions or client-provided MIME types. Avoid path traversal and public exposure of private files.
- Verify webhook signatures against the raw request body where required. Handle replay protection and idempotency for retryable events.
- Keep secrets out of source, client bundles, logs, error messages, screenshots, and generated examples. Never expose server secrets through `NEXT_PUBLIC_*` or other public environment variables. Validate required environment variables at startup.
- Return safe, minimal errors to clients. Log actionable diagnostic details on the server without tokens, passwords, session identifiers, secrets, or unnecessary personal data.
- Use security headers and a restrictive CORS allowlist appropriate to the product. Do not use wildcard origins with credentialed requests.
- Do not disable TLS verification, weaken auth checks, lower password-hash settings, or bypass security controls to make tests or local development easier.
- Treat new dependencies, migrations, generated code, and external integrations as part of the threat surface. Check maintenance, permissions, and data exposure before adding them.

## 7. Zod and API Contracts

- Use Zod to validate runtime input at TypeScript trust boundaries. Keep schemas close to the boundary or domain that owns them; do not create duplicate schemas for the same contract.
- Parse input once at the boundary, then pass validated typed data into application logic. Do not repeatedly parse already validated internal values without a reason.
- Keep transport concerns (HTTP status, headers, request parsing) separate from domain logic. Reuse the project's established response and error format; do not invent a second response envelope.
- Make authorization checks explicit and close to protected operations. Validate query parameters, pagination limits, sort keys, and filter allowlists.
- Use consistent status codes and safe error responses. Never return stack traces, SQL errors, internal paths, secrets, or raw exception messages to clients.
- Prevent accidental data leaks by explicitly selecting/serializing fields. Do not return ORM entities wholesale when they contain private fields or relations.
- Use pagination for potentially large collections. Prefer stable cursor pagination for large or frequently changing datasets when appropriate. Enforce sensible maximum page sizes.
- Use idempotency for operations that may be retried and can cause duplicate effects. Make side effects explicit and handle partial failures.

## 8. React and Next.js

- Follow the Next.js version and routing/rendering conventions already present in the project. Do not migrate routers, data-fetching models, or major framework patterns as part of an unrelated task.
- Prefer React Server Components and server-side data access by default. Add `"use client"` only when browser APIs, local interactivity, or client-side state genuinely require it. Keep the client boundary as small as practical.
- Do not move secrets, privileged database access, or authorization decisions into client components. Keep server-only modules server-only.
- Keep business logic and data access out of presentation components. Use the existing service/use-case boundary rather than duplicating logic in pages, components, route handlers, and server actions.
- Do not use `useEffect` for values that can be derived during render, for event handling that belongs in an event handler, or for data that should be loaded on the server. Avoid duplicated state and effects that cause request loops or race conditions.
- Fetch data at the closest appropriate server boundary. Avoid waterfalls, duplicate fetches, over-fetching, and client-side refetching of data already available on the server.
- Make caching and revalidation intentional. Never cache user-specific or permission-dependent data in a shared cache without correct isolation. Do not opt into caching by guesswork.
- Use stable keys for lists. Handle loading, empty, error, and permission states deliberately. Preserve semantic HTML, keyboard accessibility, labels, and focus behavior.
- Avoid unnecessary client-side libraries and large dependencies. Use dynamic imports/code splitting only when they improve a demonstrated loading or bundle problem.
- Do not use a route handler as an internal service layer. Share the underlying use case/service between server actions, route handlers, jobs, and UI entry points.

## 9. Node.js Backend

- Follow the project's existing runtime, module system, framework, and error-handling conventions. Do not mix frameworks or introduce a second backend architecture without a clear requirement.
- Handle asynchronous failures explicitly. Avoid unhandled promise rejections, floating promises, fire-and-forget work without error handling, and hidden side effects.
- Apply timeouts, cancellation, and bounded concurrency to external calls and potentially long-running work. Do not block the event loop with synchronous I/O or CPU-heavy work in request paths.
- Validate environment configuration once at startup using the project's established configuration module. Avoid scattered unchecked `process.env` reads.
- Close resources correctly, handle graceful shutdown where the service owns long-lived resources, and avoid leaking timers, streams, sockets, and listeners.

## 10. Go Backend

- Follow the repository's Go version, package layout, and existing service boundaries. Do not introduce Go services or duplicate business logic in Go unless the architecture assigns that responsibility to Go.
- Run `gofmt` on changed Go files and follow the configured Go lint/test tooling.
- Propagate `context.Context` through request-scoped I/O and downstream calls. Respect cancellation and deadlines; do not store request contexts in long-lived structs.
- Return and wrap errors with useful context. Do not silently discard errors, use `panic` for normal control flow, or expose internal error details to clients.
- Close response bodies, rows, files, and other resources. Check errors from operations that can fail, including close/flush operations when meaningful.
- Prevent goroutine leaks. Bound worker pools and concurrency; synchronize shared mutable state and check for data races. Do not start background goroutines without a clear owner and shutdown strategy.
- Prefer simple interfaces at real boundaries. Avoid interfaces and abstractions with only one trivial implementation unless they materially improve testing or decoupling.

## 11. PostgreSQL, Prisma, and Drizzle

- Use the ORM already established by the repository. Do not introduce Prisma and Drizzle side by side or switch ORM as part of a feature unless explicitly required and planned.
- Keep schema changes in versioned migrations. Never edit generated Prisma Client or other generated artifacts by hand. Use the repository's migration workflow and verify generated types/client as required.
- Design constraints in the database as well as in application code: primary keys, foreign keys, unique constraints, nullability, and check constraints where they represent real invariants.
- Use transactions for multi-step writes that must succeed or fail together. Keep transaction scope short and handle rollback/failure correctly.
- Select only the fields and relations needed. Avoid N+1 queries, unbounded result sets, accidental full-table reads, and fetching large blobs unnecessarily.
- Add indexes for real query patterns, foreign-key access, sorting, or uniqueness—not speculatively. Consider write overhead and verify expensive queries with `EXPLAIN (ANALYZE, BUFFERS)` in a safe environment when appropriate.
- Use parameterized raw SQL. Treat raw SQL as an explicit escape hatch, not the default. Never interpolate untrusted input into raw queries.
- Consider concurrency, unique races, isolation, locking, and idempotency for contested writes. Handle expected constraint errors deliberately.
- Migrations must be safe for existing data and deployed application versions. Prefer additive, backward-compatible steps. Do not drop/rename columns, rewrite production data, or run destructive migrations without explicit authorization and a recovery plan.
- Do not use `findMany`/equivalent to load an unbounded table into memory. Apply filters, limits, projections, and pagination.

## 12. Performance and Reliability

- Avoid unnecessary database/API calls, repeated parsing, redundant state updates, avoidable serialization, and work performed on every render or request without need.
- Prevent N+1 queries and request waterfalls. Batch or parallelize independent I/O only when it preserves correctness and has bounded resource use.
- Set timeouts for remote calls. Retry only transient failures, with bounded attempts, backoff, and jitter where appropriate. Do not retry non-idempotent operations blindly.
- Use caching only with a clear invalidation and authorization model. Stale or cross-user data is a correctness and security bug.
- Avoid premature abstraction, micro-optimizations, speculative caching, and complex concurrency without evidence.
- Preserve observability: meaningful structured logs and metrics for important failures and critical operations, without leaking sensitive data or adding noisy logs.

## 13. Tests and Verification

- Add or update tests for changed behavior, including relevant success, validation, authorization, failure, and edge cases. Fixes for bugs should include a regression test when practical.
- Test behavior, not private implementation details. Keep tests deterministic and isolated; do not weaken assertions or remove tests merely to make a change pass.
- Reuse the existing test framework, fixtures, factories, and conventions. Do not create a second testing stack without a reason.
- After changes, inspect available scripts and run the narrowest relevant checks first, then broader required checks when practical: tests, typecheck, ESLint, build, migration validation, and Go checks as applicable.
- Fix all errors introduced by the change. Do not hide failures, skip failing tests, weaken lint/type settings, or claim a check passed if it was not run.
- If a check cannot run, state exactly which one and why. Distinguish verified results from assumptions.

## 14. Dependencies, Generated Files, and Repository Safety

- Inspect whether a suitable dependency already exists before adding one. Add a package only when it materially reduces complexity or provides necessary, maintained functionality. Consider bundle size, security, license, and maintenance impact.
- Use the repository's package manager and lockfile. Do not mix package managers or manually edit lockfiles.
- Do not edit generated files, build output, coverage, vendor directories, or compiled artifacts unless the task explicitly targets them and the generation process is understood.
- Do not overwrite user changes, revert unrelated work, delete files, reset branches, force-push, or run destructive commands without explicit authorization.
- Do not run production migrations, mass data mutations, or commands that can destroy user data without explicit authorization and a verified backup/recovery plan.
- Keep changes scoped. Review the diff for unrelated modifications, secrets, debug code, temporary files, and accidental configuration changes before finishing.

## 15. Definition of Done and Final Response

A change is complete only when it:

- Solves the requested problem without unrelated scope expansion.
- Fits the existing architecture and naming/style conventions.
- Contains no unused imports, variables, state, effects, APIs, dependencies, comments, or dead code introduced by the change.
- Enforces server-side validation and authorization at the correct boundaries.
- Handles meaningful failure cases and does not introduce obvious performance or data-integrity regressions.
- Has appropriate tests and all feasible relevant checks run successfully.
- Has a clean, focused diff.

At completion, report:

1. What changed and why, in a few concise points.
2. The important files or behavior affected.
3. The exact checks that were run and their results.
4. Any checks not run, known limitations, migration impact, or follow-up risk.

Never claim that code was tested, linted, built, secured, or verified unless you actually performed the corresponding check. Be direct about uncertainty and failures.
