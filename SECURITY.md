# Security policy

## Supported versions

DrawBoard is currently at 0.x. Security fixes are applied to the latest commit on the default branch. There are no separately maintained release lines yet.

## Reporting a vulnerability

Please **do not open a public issue** for a vulnerability, exploit, or sensitive reproduction case.

Use the repository's **GitHub private vulnerability reporting** feature (Security → Report a vulnerability). Include:

- the affected version/commit and DSH version;
- the board or input required to reproduce the issue;
- the expected and actual security boundary;
- impact and any logs, with secrets removed.

If private vulnerability reporting is unavailable, contact the repository maintainers privately through the organization and ask for a secure channel. Do not include credentials, session tokens, private conversation content or personal data in a report.

We will acknowledge a report as soon as practical, investigate it, and coordinate a fix and disclosure with the reporter. Please allow maintainers time to patch before public disclosure.

## Threat model

DrawBoard renders content authored by a model, which may be wrong, manipulated by upstream content, or intentionally hostile. The design assumes **board data and custom widget code are untrusted**.

### Declarative surface

- Boards are JSON, bounded by size/depth/count limits and normalized before execution or display.
- Rich text becomes React elements; raw HTML is not injected.
- Expressions use a dedicated parser/interpreter with no `eval`, `Function`, property access, assignments, prototype traversal or unbounded loops.
- Declarative actions only run from explicit user interaction. Clicking an action that sends text first shows that exact text in a confirmation step, and nothing is sent until the user confirms (Cancel or Escape drops it). A `confirm` message written by the model is shown above that text, never instead of it.

### Custom HTML surface

- Model markup runs in `<iframe sandbox="allow-scripts">`, an opaque origin without parent DOM, cookies or storage.
- The frame CSP denies network, external resources, forms, subframes, plugins and navigation-related base changes. Code and visual assets must be inline or `data:`/`blob:` URLs.
- Theme values crossing into the frame are sanitized. No session tokens or secrets are provided to widget code.
- Frame messages are checked for source, protocol, shape, size and rate. `send` requires an additional host-rendered user confirmation; `open` requires confirmation and allows only HTTP(S)/mailto.
- A second frame load is treated as navigation/reload and disables the frame.
- Operators can disable custom HTML both for new calls and for already logged boards with `allowHtml: false`.

### Out of scope / important limitations

- A declarative action's text can be misleading even though its transport is safe. Users should read the text in the confirmation step before confirming.
- Availability attacks are limited by board/frame bounds and rate limits, but this is not a general-purpose hostile multi-tenant sandbox.
- Browser and DSH vulnerabilities are outside this repository's control; keep both updated.
- Preview/development tooling launches a separate local browser with a temporary profile. It must never be pointed at an authenticated Harness page to bypass verification boundaries.

When in doubt, prefer declarative blocks over `html` and report suspected boundary bypasses privately.
