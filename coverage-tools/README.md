# Patina Lab authored coverage

The PR-only report instruments the exact reviewed app/model TypeScript,
runtime server and build script in a temporary staged tree. The locked tools,
isolated loopback namespace and existing CI/Pages jobs remain unchanged.

The hosted recipe runs the targeted fixture and the 16-check browser regression
in separate Chrome profiles. It requires both suites and the two coverage maps
each collects before and after reload. It merges unique branch IDs, not the
two percentages. No thresholds are imposed. The targeted profile exercises
normal app storage; the regression still uses its separate QA storage key.

The tests cover draft recovery, normal browser pointer painting, layer guard
states, undo/redo shortcuts, a queued import and late events, output raster
values, and HTML/local preview responses. The preview tests record the
configured listen arguments but bind only to ephemeral loopback ports.

The uncovered defensive alternatives remain in scope: the unused default
commit message; a draw before the initial texture exists; layer limits and
invalid moves guarded by disabled controls; an empty sanitized filename
outside the validated project path; and the preview server's second root
containment check after filtering path segments.

Synthetic reporter check: `node coverage-tools/report.cjs self-test`.
