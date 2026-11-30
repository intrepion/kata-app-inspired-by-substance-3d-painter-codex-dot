# Patina Lab authored coverage pilot

The PR-only report instruments the exact reviewed app/model TypeScript,
runtime server and build script in a temporary staged tree. The locked tools,
isolated loopback namespace and existing CI/Pages jobs remain unchanged.

The hosted recipe runs two different isolated Chrome profiles against the
same source maps: the 11-check targeted fixture and a staged copy of the
16-check regression. The staged regression changes only the capture of
coverage before and after reload; its assertions and PASS/FAIL logic remain
unchanged. The reporter requires both suites and all four browser snapshots.
It reports each suite and their unique branch union, not the sum of two
percentages. No thresholds are enforced.

Synthetic reporter check: node report.cjs self-test.
