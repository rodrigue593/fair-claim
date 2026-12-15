"""ClaimBot: a small tool-calling agent that tells EU travellers what a delayed
flight or train owes them, traced end to end with Sentry Agent Tracing.

Run:  python agent.py "My Lyon to Barcelona flight landed 3h20 late, technical problem"
      python agent.py --scenarios        # runs the demo questions in scenarios.txt
      python agent.py                    # interactive chat

Needs OPENROUTER_API_KEY and SENTRY_DSN (see .env.example). MODEL is optional.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import uuid

import sentry_sdk
from openai import APIStatusError, OpenAI

import rules

AGENT_NAME = "ClaimBot"
BASE_URL = os.environ.get("LLM_BASE_URL", "https://openrouter.ai/api/v1")
PROVIDER = "openrouter" if "openrouter" in BASE_URL else "openai-compatible"
MAX_STEPS = int(os.environ.get("MAX_STEPS", "6"))
PREFERRED_FREE = ["openai/gpt-oss-120b:free", "openai/gpt-oss-20b:free",
                  "meta-llama/llama-3.3-70b-instruct:free", "qwen/qwen3-coder:free",
                  "mistralai/mistral-small-3.2-24b-instruct:free"]

SYSTEM = """You are ClaimBot. You help travellers in Europe find out what compensation a delayed,
cancelled or overbooked flight or train owes them, and draft a claim letter they send themselves.
Rules:
- Never compute an amount yourself. Always call check_flight_claim or check_rail_claim.
- check_flight_claim accepts a city, airport name or IATA code directly. Use find_airport only if it reports an ambiguous city.
- Use rail scheme sncf_g30 for SNCF TGV INOUI or Intercités, eu_rail for any other EU operator.
- If a needed fact is missing (delay in minutes, ticket price, notice days), ask the user for it.
- Answer in the user's language, in at most 6 short lines, with the amount and the main reason.
- You send nothing. Offer draft_claim_letter only when the claim is eligible."""

TOOLS = [
    {"type": "function", "function": {
        "name": "find_airport",
        "description": "Find IATA codes for a city, airport name or code.",
        "parameters": {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]}}},
    {"type": "function", "function": {
        "name": "check_flight_claim",
        "description": "EU 261/2004 compensation for one flight. Airports: IATA code, city or airport name.",
        "parameters": {"type": "object", "properties": {
            "from_code": {"type": "string", "description": "Departure: IATA code or city, e.g. LYS or Lyon"},
            "to_code": {"type": "string", "description": "Arrival: IATA code or city, e.g. BCN or Barcelona"},
            "disruption": {"type": "string", "enum": ["delay", "cancellation", "denied_boarding"]},
            "arrival_delay_minutes": {"type": "integer", "description": "Minutes late at final destination (delay only)"},
            "notice_days": {"type": "integer", "description": "Days of notice before departure (cancellation only)"},
            "cause": {"type": "string", "enum": list(rules.CAUSES)},
            "eu_carrier": {"type": "boolean", "description": "Airline licensed in the EU (matters for flights into the EU)"}},
            "required": ["from_code", "to_code", "disruption"]}}},
    {"type": "function", "function": {
        "name": "check_rail_claim",
        "description": "Rail delay compensation (SNCF G30 or EU 2021/782).",
        "parameters": {"type": "object", "properties": {
            "scheme": {"type": "string", "enum": list(rules.RAIL_SCHEMES)},
            "ticket_price_eur": {"type": "number"},
            "delay_minutes": {"type": "integer"}},
            "required": ["scheme", "ticket_price_eur", "delay_minutes"]}}},
    {"type": "function", "function": {
        "name": "draft_claim_letter",
        "description": "Draft a claim letter. Sends nothing.",
        "parameters": {"type": "object", "properties": {
            "passenger_name": {"type": "string"}, "company": {"type": "string"},
            "journey": {"type": "string"}, "date": {"type": "string"},
            "amount_eur": {"type": "number"}, "legal_basis": {"type": "string"}},
            "required": ["passenger_name", "company", "journey", "date", "amount_eur", "legal_basis"]}}},
]

TOOL_FUNCS = {
    "find_airport": lambda a: {"matches": [{k: x[k] for k in ("code", "name", "city", "country")}
                                           for x in rules.find_airport(a.get("query", ""))]},
    "check_flight_claim": lambda a: rules.check_flight_claim(**a),
    "check_rail_claim": lambda a: rules.check_rail_claim(**a),
    "draft_claim_letter": lambda a: rules.draft_claim_letter(**a),
}
TOOL_DESC = {t["function"]["name"]: t["function"]["description"] for t in TOOLS}


def init_sentry() -> None:
    dsn = os.environ.get("SENTRY_DSN")
    if not dsn:
        print("SENTRY_DSN is not set: running without tracing.", file=sys.stderr)
    sentry_sdk.init(
        dsn=dsn,
        traces_sample_rate=1.0,
        data_collection={"gen_ai": {"inputs": True, "outputs": True}},
        environment=os.environ.get("SENTRY_ENVIRONMENT", "demo"),
        release=os.environ.get("CLAIMBOT_RELEASE", "claimbot@2"),
    )


def candidate_models(client: OpenAI) -> list:
    """MODEL if set, else every free model that supports tool calls, preferred ones first."""
    if os.environ.get("MODEL"):
        return [os.environ["MODEL"]]
    free = []
    try:
        for m in client.models.list().data:
            params = (getattr(m, "model_extra", None) or {}).get("supported_parameters") or []
            if m.id.endswith(":free") and "tools" in params:
                free.append(m.id)
    except Exception:  # listing is a convenience only
        pass
    ordered = [m for m in PREFERRED_FREE if m in free] + [m for m in free if m not in PREFERRED_FREE]
    return ordered or PREFERRED_FREE


class ModelPool:
    """Free models come and go (404) and get rate-limited (429): retry, then fall back to the next one."""

    def __init__(self, models: list):
        self.models = models
        self.i = 0

    @property
    def current(self) -> str:
        return self.models[self.i]

    def chat(self, client: OpenAI, **kwargs):
        retries = int(os.environ.get("RETRIES_PER_MODEL", "2"))
        last = None
        for _ in range(len(self.models)):
            for attempt in range(retries + 1):
                try:
                    return client.chat.completions.create(model=self.current, **kwargs)
                except APIStatusError as exc:
                    last = exc
                    sentry_sdk.capture_exception(exc)
                    if exc.status_code == 429 and attempt < retries:
                        time.sleep(3 * (attempt + 1))
                        continue
                    if exc.status_code not in (404, 429, 502, 503):
                        raise
                    break
            print(f"[ClaimBot] {self.current} failed ({last.status_code}), trying next model", file=sys.stderr)
            self.i = (self.i + 1) % len(self.models)
        raise last


def run_tool(name: str, raw_args: str) -> str:
    with sentry_sdk.start_span(name=f"execute_tool {name}", attributes={
        "sentry.op": "gen_ai.execute_tool",
        "gen_ai.operation.name": "execute_tool",
        "gen_ai.agent.name": AGENT_NAME,
        "gen_ai.tool.name": name,
        "gen_ai.tool.description": TOOL_DESC.get(name, "unknown tool"),
        "gen_ai.tool.call.arguments": raw_args or "{}",
    }) as span:
        try:
            if name not in TOOL_FUNCS:
                raise rules.ToolInputError(f"Unknown tool {name}.")
            try:
                args = json.loads(raw_args or "{}")
            except json.JSONDecodeError as exc:
                raise rules.ToolInputError(f"Arguments were not valid JSON: {exc}") from exc
            if not isinstance(args, dict):
                raise rules.ToolInputError("Arguments must be a JSON object.")
            try:
                result = TOOL_FUNCS[name](args)
            except rules.ToolInputError:
                raise
            except (TypeError, ValueError, AttributeError) as exc:  # wrong names or types from the model
                raise rules.ToolInputError(f"{type(exc).__name__}: {exc}") from exc
        except rules.ToolInputError as exc:
            span.status = "error"
            span.set_attribute("error.type", type(exc).__name__)
            result = {"error": str(exc)}
        out = json.dumps(result, ensure_ascii=False)
        span.set_attribute("gen_ai.tool.call.result", out)
        return out


def ask(client: OpenAI, pool: "ModelPool", history: list, user_text: str) -> str:
    history.append({"role": "user", "content": user_text})
    with sentry_sdk.start_span(name=f"invoke_agent {AGENT_NAME}", attributes={
        "sentry.op": "gen_ai.invoke_agent",
        "gen_ai.operation.name": "invoke_agent",
        "gen_ai.agent.name": AGENT_NAME,
        "gen_ai.provider.name": PROVIDER,
        "gen_ai.request.model": pool.current,
        "gen_ai.input.messages": json.dumps([{"role": "user", "parts": [{"type": "text", "content": user_text}]}],
                                            ensure_ascii=False),
    }) as span:
        answer = "(no answer: step limit reached)"
        for step in range(MAX_STEPS):
            resp = pool.chat(
                client, messages=[{"role": "system", "content": SYSTEM}] + history,
                tools=TOOLS, temperature=0)
            msg = resp.choices[0].message
            calls = msg.tool_calls or []
            history.append({"role": "assistant", "content": msg.content or "",
                            **({"tool_calls": [c.model_dump() for c in calls]} if calls else {})})
            if not calls:
                answer = msg.content or ""
                break
            for c in calls:
                history.append({"role": "tool", "tool_call_id": c.id,
                                "content": run_tool(c.function.name, c.function.arguments)})
        span.set_attribute("claimbot.steps", step + 1)
        span.set_attribute("claimbot.model_used", pool.current)
        span.set_attribute("gen_ai.output.messages", json.dumps(
            [{"role": "assistant", "parts": [{"type": "text", "content": answer}]}], ensure_ascii=False))
        return answer


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("question", nargs="*")
    p.add_argument("--scenarios", action="store_true", help="run every line of scenarios.txt as its own conversation")
    a = p.parse_args()
    key = os.environ.get("OPENROUTER_API_KEY") or os.environ.get("OPENAI_API_KEY")
    if not key:
        sys.exit("Set OPENROUTER_API_KEY (free key from openrouter.ai/keys).")
    init_sentry()
    client = OpenAI(base_url=BASE_URL, api_key=key)
    pool = ModelPool(candidate_models(client))
    print(f"[ClaimBot] models to try: {', '.join(pool.models[:6])}", file=sys.stderr)

    def conversation(lines):
        sentry_sdk.ai.set_conversation_id(str(uuid.uuid4()))
        history = []
        for line in lines:
            print(f"\n> {line}")
            t = time.time()
            try:
                print(ask(client, pool, history, line))
            except Exception as exc:  # keep the demo going, Sentry already has the error
                sentry_sdk.capture_exception(exc)
                print(f"[error] {type(exc).__name__}: {exc}")
            print(f"[{time.time() - t:.1f}s]", file=sys.stderr)

    if a.scenarios:
        path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "scenarios.txt")
        with open(path, encoding="utf-8") as f:
            blocks = [b for b in f.read().split("\n\n") if b.strip()]
        for b in blocks:
            conversation([l.strip() for l in b.splitlines() if l.strip() and not l.startswith("#")])
    elif a.question:
        conversation([" ".join(a.question)])
    else:
        sentry_sdk.ai.set_conversation_id(str(uuid.uuid4()))
        history = []
        while True:
            try:
                line = input("\nYou: ").strip()
            except (EOFError, KeyboardInterrupt):
                break
            if line:
                try:
                    print("ClaimBot:", ask(client, pool, history, line))
                except Exception as exc:  # e.g. 429 rate limit on a free model
                    sentry_sdk.capture_exception(exc)
                    print(f"[error] {type(exc).__name__}: {exc}")
    sentry_sdk.flush()


if __name__ == "__main__":
    main()
