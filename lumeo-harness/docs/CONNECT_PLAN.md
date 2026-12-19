# Connecting a user's own AI account to the Lumeo harness

Status: plan only, nothing built. Research date: 2026-12-15. Terms and billing rules at both providers changed several times in 2026, so re-check the linked pages before each phase starts.

## Recommendation

1. Ship "Use an API key" for Anthropic and OpenAI first (the sanctioned path for both, stored in the OS credential store, plus a per-provider data-send consent).
2. Add "Connect ChatGPT" second, through OpenAI's documented Sign in with ChatGPT open-source flow, but only after the principal confirms the harness qualifies (open source) or OpenAI approves it as a partner.
3. Do not build "Connect Claude" as a login. Anthropic forbids third-party apps from offering Claude.ai login or handling subscription credentials; the subscription-via-CLI route is a gray area to settle with Anthropic before any code.

## Per-provider table

| Path | Sanctioned? | What the user clicks | What the harness stores | Data sent and where | Risk | Status |
|---|---|---|---|---|---|---|
| Anthropic API key | Yes. Anthropic tells developers building products to use API key auth via Console or a cloud provider. | Pastes key at `lumeo connect key anthropic` | The key, in OS credential store | Prompts, tool results and document text to the Anthropic Messages API | Low. Key billed to its owner. | Confirmed. https://code.claude.com/docs/en/legal-and-compliance (fetched 2026-12-15) |
| OpenAI API key | Yes, standard. Codex docs also say to use Platform API keys for general API calls. | Pastes key at `lumeo connect key openai` | The key, in OS credential store | Prompts and tool results to api.openai.com/v1 | Low. | Confirmed that API keys are the general path (https://learn.chatgpt.com/docs/auth, 2026-12-15). Retention and training terms for API data not checked here. |
| Connect ChatGPT (Sign in with ChatGPT, plan usage) | Yes for open-source clients (public docs, dynamic client registration, no client secret) and selected commercial partners (limited trial, interest form). Launched at DevDay 2026-09-29 per secondary reporting. | "Connect ChatGPT", browser opens auth.openai.com, user signs in, separately approves plan usage | Access token, rotating refresh token, expiry, scopes, issued client id, account email, in OS credential store | Identity data (name, email, picture) from auth.openai.com. Prompts and tool results to api.openai.com/v1 Responses API (`store:false`, streaming). No conversations, memories or API key shared. | Medium. Preview program; eligibility of a closed or commercial harness unconfirmed; Plus users share one 5-hour window across apps; user can cap or disconnect any time. | Confirmed documented. Eligibility of Lumeo unconfirmed. https://developers.openai.com/siwc/quickstart , https://developers.openai.com/siwc/token-sharing-open-source/sign-in , https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites (all 2026-12-15) |
| Read Codex CLI's `auth.json` | Not documented as allowed. Codex docs call tokens "intended for trusted scripts, schedulers, and private CI runners" and say to treat the file like a password. | n/a | n/a | n/a | High. Reuses another tool's credential. | Do not build. Unconfirmed permission. https://learn.chatgpt.com/docs/auth |
| Login with Claude (Pro/Max/Team token in the harness) | No. Anthropic does not permit third parties to offer Claude.ai login, route requests through plan credentials, or "collect, store, or intermediate" Claude.ai credentials. Agent SDK page adds "unless previously approved". | n/a | n/a | n/a | High. Enforcement without notice; Anthropic enforced in early 2026. | Confirmed prohibited. https://code.claude.com/docs/en/legal-and-compliance , https://code.claude.com/docs/en/agent-sdk/overview (2026-12-15), https://www.theregister.com/2026/02/20/anthropic_clarifies_ban_third_party_claude_access |
| Delegate to the user's own logged-in `claude -p` subprocess | Unclear. Legal page lets an end user sign in to the unmodified Claude Code binary with their own plan. Support page (updated 2026-10-30) says `claude -p`, Agent SDK and third-party app usage draw from subscription limits and the announced 2026-06-15 split is paused. But the SDK page says third parties may not offer Claude.ai login or rate limits "for their products". | "Use my Claude CLI" (the user already ran `claude` login themselves) | Nothing. Harness never touches Claude credentials. | Prompts go to Anthropic through the user's own CLI | Medium to high. Billing rules changed four times this year (Feb ban, Apr 4 extra-usage move, May 14 announcement, Jun 15 pause). | Unconfirmed. https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan . Needs written answer from Anthropic. |
| Delegate to the user's own `codex exec` | Not addressed in any page found. | n/a | Nothing | Prompts to OpenAI via Codex | Unknown | Unconfirmed. Not planned; Sign in with ChatGPT covers the same need officially. |
| Claude Platform OAuth, Linked billing | Yes, beta, for a hosted back end whose customers have their own Claude API organization. | Customer admin clicks "Link your Claude organization" | n/a for a local tool | Messages API, billed to customer org | Not a fit: needs an OAuth app registered in the vendor's paying org, workload identity federation, and an API-billed customer org (subscription-only orgs cannot link). Beta, not for production. | Confirmed to exist. https://platform.claude.com/docs/en/manage-claude/oauth-apps/linked-billing (2026-12-15) |

## User flows

### Use an API key
1. Run `lumeo connect key anthropic` (or `openai`).
2. The CLI prompts for the key with hidden input; it is never accepted as an argument, so it stays out of shell history.
3. The CLI sends one tiny test request, stores the key in the OS credential store, and prints `anthropic: connected (api key)`.
4. The CLI shows the data-send notice (below) and asks for consent for this provider.

### Connect ChatGPT (phase 2)
1. Run `lumeo connect chatgpt`.
2. The CLI prints what will be shared: ChatGPT name and email for the account label, and plan usage; no conversations, memories or API key. It asks to continue.
3. The browser opens auth.openai.com. The user signs in and, as a separate step, approves plan usage.
4. The CLI receives the code on 127.0.0.1, exchanges it, checks that the plan-usage scope was actually granted (an ID token alone does not authorize it), and stores the tokens.
5. The CLI prints `openai: connected (ChatGPT plan, a***@example.com)` and the consent notice.
6. Limits are managed by the user in ChatGPT Settings > Usage. Disconnect lives at Settings > Security and login > Login connections.

### Connect Claude
1. Run `lumeo connect claude`.
2. The CLI explains that Anthropic does not allow third-party sign-in with a Claude subscription and offers `lumeo connect key anthropic` instead. No login is attempted. (Optional experimental CLI delegation only if the principal and Anthropic approve, phase 3.)

### Data-send notice and consent
Before the first job on a workspace for a provider, the CLI says: "This job sends your prompt, tool results and document text to <provider endpoint>. Nothing else leaves this machine." The user types `yes`; consent is saved as provider id, workspace path hash and timestamp in the non-secret config file. Without it, the job exits with a clear error before any network call. The model only ever sees what the harness tools return; the audit chain and OpenBooks store are never put in a prompt by the connect layer.

### Picking the provider for a job
1. `--provider` flag.
2. `LUMEO_PROVIDER` environment variable.
3. `default_provider` in the config file (`lumeo use <provider>`).
4. If exactly one provider is connected, that one.
5. Otherwise fail and list connected providers. There is no silent fallback to another provider, because that would send data somewhere the user did not choose.

`LUMEO_MODEL` stays required; the harness does not guess model ids.

## Storage and security design

| Item | Where | Revoke |
|---|---|---|
| API keys | OS credential store (Windows Credential Manager, macOS Keychain, libsecret), service `lumeo-harness`, one entry per provider | `lumeo disconnect <provider>` deletes the entry. User also revokes the key in the provider console. |
| ChatGPT tokens | Same store, one JSON entry: access token, refresh token, expiry, scopes, client id, account email | `lumeo disconnect chatgpt` deletes the entry and prints the ChatGPT settings path to remove the connection on OpenAI's side. Disconnecting does not reverse usage already recorded. |
| Fallback when no OS store | A file in the per-user config directory, created with owner-only permissions (0600 on Unix; owner-only ACL on Windows, to verify) | Same command deletes the file entry |
| Non-secret config | `config.json` in the per-user config directory: default provider, consent records, model id | Edit or delete |
| Environment variables | `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` keep working and win over the store (CI use) | Unset |

Never in the repo, run folders, `run.json`, audit events, logs or error text. Controls:

- One `redact(text)` function holds every secret loaded in the process (keys, access tokens, refresh tokens) and is applied to all provider error text and exception messages before they leave the provider module. It generalizes the single-secret redaction already in `agent.py` without editing that file.
- `run.json` and events record only: provider id, auth kind (`api_key` or `chatgpt_plan`), model id, consent timestamp. Never a key, token, prefix, suffix or hash of one.
- Provider HTTP errors are reduced to status code plus redacted message. Request headers are never logged.
- Refresh tokens rotate: after each refresh, replace access token, refresh token, expiry and scopes in one write.
- The CLI shows, for `lumeo accounts`: provider, auth kind, connected yes/no, account email for ChatGPT, default marker, consent state. It never prints any part of a secret.
- Loopback listener binds 127.0.0.1 only, uses a fresh `state`, `nonce` and PKCE S256 verifier per attempt, and shuts down after one callback.

## Provider abstraction

Keep the existing `Model` protocol as is: `turn(system, messages, tools)` returns `{"stop_reason", "content"}` with Anthropic-style blocks (`text`, `tool_use`, `tool_result`). That shape stays the canonical internal format. Add one adapter and one resolver:

```python
class OpenAIModel:
    def __init__(self, credential: Credential, model_id: str) -> None: ...
    def turn(self, system: str, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> dict[str, Any]: ...

class Credential(Protocol):
    def headers(self) -> dict[str, str]: ...
    def secrets(self) -> tuple[str, ...]: ...

def resolve_model(provider: str | None) -> Model: ...
```

`OpenAIModel.turn` translation:
- tools `{name, description, input_schema}` become `{"type": "function", "name", "description", "parameters"}`;
- assistant `tool_use` blocks become `function_call` items with `call_id` set to the block id; `tool_result` blocks become `function_call_output` items;
- response `message` items become `text` blocks, `function_call` items become `tool_use` blocks;
- `stop_reason` is `tool_use` when any function call came back, else `end_turn`;
- the request sets `store: false` and streams; the adapter assembles the stream into one reply (the plan-usage flow documents streaming).

Two credential kinds satisfy `Credential`: an API-key bearer and a ChatGPT plan token that refreshes itself. `AnthropicModel` gets the same `Credential` argument later. Direct Responses API calls are used instead of OpenAI's Codex app-server because the harness already owns its tool loop; app-server would run a second agent loop.

New modules: `credentials.py` (store, redact, consent), `connect.py` (CLI commands, OAuth), `openai_model.py`, `providers.py` (resolver). Wiring into `agent.py`, `run.py` and `tests/test_e2e.py` waits until the agent-loop work there is finished.

## Phased rollout

**Phase 1: API keys, smallest safe slice.** Credential store, `connect key`, `accounts`, `disconnect`, consent gate, provider resolution, `OpenAIModel` with API key, redaction.
Acceptance:
- a test that runs a job with a sentinel key against a failing fake provider and finds the sentinel in no `run.json`, event file, log capture or exception text;
- store round-trip tests with an in-memory fake store and the owner-only file fallback;
- a job without consent exits before any network call;
- provider selection precedence tests, including the no-silent-fallback case;
- `ScriptedModel` tests unchanged and green.

**Phase 2: Connect ChatGPT.** Loopback PKCE sign-in, scope check, rotating refresh, streaming adapter path, revoke instructions. Only after the open-source or partner question below is answered.
Acceptance:
- an end-to-end test against a fake local OAuth server covering success, denied plan usage (identity only), expired access token with refresh, and refresh failure;
- refresh replaces all token fields in one write;
- sentinel test extended to access and refresh tokens;
- one manual sign-in by the principal on a real Plus or Pro account, then disconnect on both sides.

**Phase 3: Decided by the answers below.** One of: apply to OpenAI as a commercial partner; get written approval from Anthropic for either subscription-CLI delegation or a Login with Claude; evaluate Linked billing if Lumeo ever hosts a back end.
Acceptance: the provider's written approval is recorded in this file with its date before any code ships.

## Open questions for the principal

1. Is the Lumeo harness published as open source (public repo with an open license)? Yes means Phase 2 can use the public flow; No means file OpenAI's commercial interest form first.
2. Credential storage: (a) add the `keyring` dependency, (b) stdlib only with owner-only file, (c) `keyring` optional with file fallback. Which?
3. Should `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` in the environment win over stored credentials? Yes or no.
4. Consent: (a) once per provider per workspace, or (b) a `--allow-send` flag on every job. Which?
5. Should the harness ask Anthropic in writing whether delegating to the user's own `claude -p` is allowed? Yes or no. Until answered, it is not built.
6. Should the harness ask Anthropic for approval to offer Login with Claude? Yes or no.
7. Is a hosted Lumeo back end planned within the year? Yes makes Linked billing and OpenAI commercial partnership worth pursuing; no drops both.
8. Keep `LUMEO_MODEL` mandatory with no per-provider defaults? Yes or no.

## Not verified in this research

- OpenAI and Anthropic API data retention and training terms.
- Whether Windows owner-only ACLs apply cleanly to the fallback file.
- Which ChatGPT tiers qualify: OpenAI help pages disagree (Go, Plus, Pro, Business versus Plus and Pro only).
- Whether the device-code flow is available for the open-source plan-usage flow (the sign-in guide describes only the loopback flow).
- Whether Anthropic's April 4 harness enforcement actually took effect as reported; the official support page now says the June changes are paused.
