# ClaimBot

A small tool-calling agent that tells travellers in Europe what a delayed, cancelled or
overbooked flight or train owes them, and drafts a claim letter they send themselves.
The amounts never come from the model: they come from deterministic tools that apply
Regulation (EC) 261/2004, Regulation (EU) 2021/782 and the SNCF G30 guarantee


`rules.py` is reused from my earlier project [Fair Claim](https://rodrigue593.github.io/fair-claim/) (Dec 14, 2026). What is new here is the agent loop and its tracing.

Every run is traced with **Sentry Agent Tracing**: one `invoke_agent` span per user turn,
one `chat` span per model call (automatic OpenAI integration), and one `execute_tool`
span per tool call, with arguments, results, errors, tokens and latency.

## Run

```bash
cp .env.example .env    # add OPENROUTER_API_KEY and SENTRY_DSN
./run.sh --scenarios    # 5 demo conversations from scenarios.txt
./run.sh "My Lyon to Barcelona flight landed 3h20 late, technical problem"
```

Works with any OpenAI-compatible endpoint (`LLM_BASE_URL`, default OpenRouter) and an
open-weight model (default: a free gpt-oss model on OpenRouter; override with `MODEL`).

## Files

- `agent.py`: the agent loop, tool schemas and Sentry spans.
- `rules.py`: the compensation rules (pure functions, no network).
- `scenarios.txt`: the demo conversations.

ClaimBot sends nothing to airlines or rail operators and gives no legal advice.
