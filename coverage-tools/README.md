# Patina Lab authored coverage pilot

The PR-only, report-only check measures authored app/model TypeScript, the
runtime server and the build script. It verifies baseline input Git objects
and that app/model TypeScript reproduces shipped JS before instrumenting them.
The staged app never replaces the shipped app. No threshold is enforced.

The Linux hosted recipe uses locked coverage dependencies and preinstalled
Chrome. Model, build, loopback server and Chrome execute in a disposable
network namespace with loopback only and an unprivileged, stripped environment.
Browser assertions check user-visible behavior, and browser coverage captures
separate app maps before and after reload. The reporter rejects missing roots,
altered layouts/counters, missing browser realms and non-passing DOM results.
The existing regression and Pages workflows are separate and unchanged.

The workflow prints measured totals and categories per authored file. Its
targeted coverage fixture does not include the original 16-check regression
fixture. Do not add totals from independent reports or infer target attainment
without exact hosted evidence.

Synthetic reporter self-check: node report.cjs self-test.
