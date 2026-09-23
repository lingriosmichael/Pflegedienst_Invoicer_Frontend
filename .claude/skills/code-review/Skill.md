Use when reviewing a pull request, reviewing a diff, or being asked "review this code", "does this PR look good", or "full review". Covers correctness, edge cases, SOLID/DRY, security, performance, dead/legacy code, architecture, tests, and style for a production Node/TypeScript codebase.

Code Review Checklist (Full / Production-Grade)

Work top-down: correctness and security first (these block merge), then design/architecture, then style (these are usually suggestions, not blockers). Don't let style nits substitute for checking the things that actually break in production.

1. Correctness & bugs
Does the change actually do what the PR description claims? Re-derive intended behavior from the diff — don't trust the title or description at face value.
Trace the logic against real inputs, not just the happy path the author tested.
Off-by-one errors: loop bounds, array slicing, pagination offsets, < vs <=.
Boolean logic: inverted conditions, missing !, &&/|| precedence mistakes, De Morgan's law errors when negating compound conditions.
Type coercion bugs: == vs ===, truthy/falsy traps (0, '', NaN treated as "empty"), implicit string/number conversion.
Mutation bugs: is a shared object/array being mutated when the caller expected a copy? Does a function accidentally mutate its arguments?
Return value ignored/unused: does a function's result get discarded when it should have been checked or awaited?
2. Edge cases
Empty input: empty array, empty string, empty object, zero elements.
Boundary values: zero, negative numbers, MAX_SAFE_INTEGER, empty vs single-item vs many-item collections.
Null/undefined at every layer — not just function args, but nested object fields, API responses, and DB query results that can legitimately be null.
Concurrency: what happens if this function/endpoint is called twice at once, or the underlying data changes mid-operation (race conditions, stale reads, double-submits)?
Time-based edge cases: timezones, DST transitions, leap years/seconds, clock skew between services.
Unicode/encoding: multi-byte characters, emoji, RTL text — anywhere string length or indexing is used for anything user-facing.
Failure of a dependency: what happens if the DB call times out, the external API returns 500, or a queue message is delivered twice?
3. SOLID principles
Single Responsibility — does this class/function have one reason to change? Flag functions doing validation + business logic + I/O all in one place; suggest splitting.
Open/Closed — can new behavior be added without modifying existing tested code (e.g. via a new implementation of an interface, a new case handled through polymorphism/strategy) rather than an ever-growing if/else or switch on type?
Liskov Substitution — does a subclass/implementation actually honor the contract of its interface/base class (same pre/post-conditions), or does it throw/behave unexpectedly in a way a caller using the interface wouldn't expect?
Interface Segregation — are consumers forced to depend on methods they don't use? Flag "fat" interfaces where most implementers only need a subset.
Dependency Inversion — does business logic depend on concrete implementations (a specific DB client, a specific HTTP library) instead of an abstraction, making it hard to test or swap out? Are dependencies injected rather than constructed inline where testability matters?

Apply these with judgment — a 10-line utility function doesn't need a strategy pattern. Flag violations that actually cost something (untestable code, a class that's grown unrelated responsibilities, a switch statement that gets a new case every sprint), not every deviation from textbook purity.

4. DRY (and its limits)
Same logic duplicated in 3+ places → flag for extraction into a shared function/module.
Same magic number/string repeated → should be a named constant.
Copy-pasted test setup → extract to a shared fixture/helper.
Don't over-apply this: two pieces of code that look similar today but serve different concerns (and will likely diverge) are better left separate than prematurely merged behind a leaky abstraction. Duplication is cheaper than the wrong abstraction.
5. TypeScript specifics
No new any without a comment explaining why it's necessary. Prefer unknown + narrowing.
No as type assertions that paper over a real mismatch — an assertion should be provably safe, not a way to silence the compiler.
Exported function signatures have explicit return types (don't rely on inference for public APIs).
Discriminated unions used instead of optional-field soup for "one of several shapes" data.
New types/interfaces named for what they represent, not Props2 / DataType / Thing.
strictNullChecks-style safety: no non-null assertions (!) without a genuine guarantee just above them.
6. Error handling
Errors are caught where they can be meaningfully handled, not swallowed with an empty catch {} or a bare console.log.
Thrown/logged errors carry enough context to debug from a log line alone: what operation, what input, what entity ID — not just "failed" or "error occurred."
Async functions that can reject have their callers actually handling rejection — no unhandled promise warnings, no fire-and-forget .then() without a .catch().
Errors are typed/classed meaningfully (validation error vs not-found vs upstream failure) rather than one generic Error for everything, if the codebase supports that distinction.
Retries (if any) are bounded and don't retry non-idempotent operations blindly.
7. Security
No secrets, tokens, or credentials committed — including in test fixtures, comments, or example configs.
User input validated/sanitized before it reaches a DB query (injection), a shell command, a template render (XSS/SSTI), or a file path (path traversal).
Authorization checked, not just authentication — does this endpoint verify the caller can access this specific resource, not just that they're logged in?
No new dependency added without a quick check that it's maintained and reasonably trustworthy — flag unfamiliar or oddly-scoped packages for a second look.
Sensitive data (PII, tokens, passwords) isn't logged.
8. Performance
No N+1 queries — a loop that hits the DB/an API once per item should batch instead.
No unbounded loads — pagination/limits on anything that reads a collection that could grow large.
No obviously quadratic-or-worse logic where linear is achievable on data that will scale.
Expensive work (parsing, crypto, big computations) isn't repeated unnecessarily inside a hot path/loop when it could be hoisted out or cached.
9. Dead code & legacy cleanup
Flag code that's now unreachable as a result of this change (an old branch, a feature flag that's always true/false now, a function no longer called anywhere).
Flag commented-out code blocks and stray console.log/debugger statements — these should not merge.
If this PR touches a file with clearly legacy patterns (old callback style next to new async/await, deprecated API usage, TODOs older than a few months), note it — doesn't have to block the PR, but call it out rather than silently building on top of it.
Flag now-unused imports, exports, types, and dependencies in package.json that this change orphaned.
10. Tests
New behavior has tests (see the testing-conventions skill for what "enough" coverage looks like).
Tests assert something meaningful — not just "does not throw."
Bug fixes include a regression test that fails on the old code.
Tests aren't tautological (asserting a mock returns what the mock was told to return, proving nothing about real behavior).
11. Architecture & maintainability
Function/class does one thing; if it's grown past ~40–50 lines or has deep nesting (3+ levels), suggest extracting.
Naming is specific: userId not id, pendingInvoices not data.
Comments explain why, not what — the code should already say what it does.
Check that this change fits the existing architecture (layering, module boundaries) rather than reaching across layers it shouldn't (e.g. a route handler talking directly to the DB, bypassing the service layer).
12. How to give feedback
Separate blocking issues (correctness, security, data loss risk) from suggestions (style, minor DRY, naming) explicitly — prefix nits with "nit:" so the author knows what's optional.
Point to the specific line/file, not just "this needs work."
Explain why something is an issue, not just that it is — a reviewer who says "this will break under concurrent writes because X" teaches something; "fix this" doesn't.
If something is genuinely good (a clean abstraction, a well-named test, a caught edge case), say so — review isn't only for problems.