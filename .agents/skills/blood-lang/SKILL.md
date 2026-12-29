---
name: blood-lang
description: >-
  Version-pinned Blood 0.0.26 stack profile distilled from blood-lang.org and
  `blood guide`. Use when authoring, testing, reviewing, or building Blood code
  in orbital-pulse.
---

# Stack Profile: Blood 0.0.26

- **Category:** Language / Runtime / HTTP Server
- **Target Version:** `blood 0.0.26 (#26b18274)`
- **Last Verified:** 2026-12-29
- **Source Docs:**
  - https://blood-lang.org/
  - https://github.com/anomalyco/blood
  - Local CLI: `blood guide overview|std|effects|packages|testing|ui|ffi|traps`

## Canonical Commands
- **Check:** `blood check`
- **Test:** `blood test` (`--list`, `-k SUB`, `--show-output`, `--release`)
- **Lint:** `blood lint`
- **Build:** `blood build <pkg>.main -o ./bin/<name>` (requires Clang 16+)
- **Run:** `blood run` (or `blood run --release`)
- **Packages:** `blood pkg add <name>`, `blood pkg lock`, `blood pkg info <name>`

## Manifest (`package.blood`)
```blood
Package {
    name: "orbital_pulse"
    entry: "orbital_pulse.main"
    caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio]
    deps: [
        Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "http.tls", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
    ]
    // Copy exact `Grant { via: [...], ... }` lines printed by `blood pkg add`!
}
```

## Key Syntax & Ownership Idioms
- Minimal file: `namespace orbital_pulse` at top, no imports, full module paths.
- Struct/enum derivation: `@derive(Copy, Eq, Show)` / `@derive(std.Json)`.
- Option/Result: `.Some(v)` / `.None`, `if x is .Some(v) { .. }`, `??` default.
- Loops: `continue(..)` carries loop state; `loop` requires `break`/`return` or use `while true { .. }`.
- Safe UTF-8: collect external bytes in `std.bytes.Bytes`, then `.to_str()?`.
- Defer cleanup: `defer close(move fd)` (`errdefer` runs only on failure).
- Keywords to escape: `r#region`, `r#recur`, `r#test`.
- Parenthesize `{ .. }` struct literals and closures inside `if`/`while`/`for`/`match` headers.

## Known Traps (0.0.26 Pre-Alpha)
- No `/* */` comments, no `as` casts, no `String`/`Substring`, no `dyn`, no `Map.iter()`.
- Arithmetic `+ - *` traps on overflow; integer conversions wrap silently—clamp before converting.
- External `http`/`tls` deps require explicit `caps` and transitive `Grant { via: [...] }` entries in `package.blood`!
- Pre-alpha caveat: Blood's `tls` / `http.tls` is unaudited—use only for dev/demo upstream fetches, keep local server on `127.0.0.1`, and never expose unrestricted URL forwarding.
- If `blood pkg add http.tls` is unavailable or fails TLS handshake against an upstream host, document clearly and use a thin verified fallback (e.g. `std.sys.Process.run` with `curl` strictly allowlisted—or check `http.tls` empirically first!).
