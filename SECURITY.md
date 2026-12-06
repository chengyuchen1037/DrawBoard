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

- `html` blocks are **off by default** (`allowHtml: false`). Enable them only when you trust everything the model reads: the frame is not network-isolated (see below).
- Model markup runs in `<iframe sandbox="allow-scripts">`, an opaque origin without parent DOM, cookies or storage.
- The frame CSP blocks `fetch`/XHR, images, fonts, media, CSS links, forms, subframes, plugins and `<base>` changes, so code and visual assets must be inline or `data:`/`blob:` URLs. **It does not make the frame network-less.** A CSP cannot restrict navigation, so a script in the frame can still navigate the frame to a URL that carries data, open a WebRTC connection or trigger `dns-prefetch`, all without a click. The second-load check below stops the widget, but only after that first request has gone out.
- Theme values crossing into the frame are sanitized. No session tokens or secrets are provided to widget code.
- Frame messages are checked for source, protocol, shape, size and rate. `send` requires an additional host-rendered user confirmation; `open` requires confirmation and allows only HTTP(S)/mailto. `draft` writes into the composer **without** a confirmation (the user still has to press Send).
- A second frame load is treated as navigation/reload and disables the frame.
- With `allowHtml: false` (the default) custom HTML is rejected for new calls and not executed for boards already in the conversation log. The browser asks the Host for the setting and treats a slow, failed or unusable answer as `false`; the Host treats any value other than a boolean or `"true"`/`"false"` as `false`, so a mistyped YAML value cannot turn it on.

### Out of scope / important limitations

- A declarative action's text can be misleading even though its transport is safe. Users should read the text in the confirmation step before confirming.
- With `allowHtml: true`, a prompt-injected model can send conversation text to a third-party server through the channels above, with no approval step and outside Host tool policies such as `denyEffects: ['web']`. Enable it only for trusted input.
- Availability attacks are limited by board/frame bounds and rate limits, but this is not a general-purpose hostile multi-tenant sandbox.
- Browser and DSH vulnerabilities are outside this repository's control; keep both updated.
- Preview/development tooling launches a separate local browser with a temporary profile. It must never be pointed at an authenticated Harness page to bypass verification boundaries.

When in doubt, prefer declarative blocks over `html` and report suspected boundary bypasses privately.
