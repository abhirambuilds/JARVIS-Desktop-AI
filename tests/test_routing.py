import datetime as dt
import json
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import httpx
from pydantic import ValidationError

from routing import (
    Answer,
    LocalAction,
    RouteRequest,
    Router,
    clock_reply,
    decide,
    safe_math_reply,
    short_question,
    unsupported_realtime_reply,
)

PUBLIC = "Plan a short beginner workshop on data visualization."
PRIVATE = "Private project note: the timeline for Zebra Workshop is under review."
EXCERPT = "What are common accessibility checks for charts?"


class RouteDecisionTests(unittest.TestCase):
    def test_short_answers_preserve_plans_and_detailed_requests(self):
        self.assertTrue(short_question("Why is the sky blue?"))
        self.assertTrue(short_question("What is the capital of India?"))
        for text in ("Give me a plan", "How do I write a report?", "What are the steps?",
                     "Why does this fail? Explain in detail.", "Private local task: Write a memo"):
            self.assertFalse(short_question(text))

    def test_twenty_cases(self):
        cases = [
            ("time", {}, True, "direct"),
            ("What is the date?", {}, True, "direct"),
            ("System status", {"offline": True}, True, "direct"),
            ("Hello, Jarvis.", {"mode": "public", "cloud_consent": True}, True, "direct"),
            ("Help", {"mode": "mixed"}, True, "direct"),
            (PRIVATE, {}, True, "local"),
            ("Summarize this private diary entry.", {}, True, "local"),
            ("Explain how a solar eclipse happens.", {}, False, "local"),
            ("Propose steps for improving a local test suite.", {}, True, "local"),
            (PUBLIC, {"mode": "public"}, True, "local"),
            (PUBLIC, {"mode": "public", "cloud_consent": True, "offline": True}, True, "local"),
            (PUBLIC, {"mode": "public", "cloud_consent": True}, False, "local"),
            (PUBLIC, {"mode": "public", "cloud_consent": True}, True, "cloud"),
            ("Draft a public explanation of Newton's laws.", {"mode": "public", "cloud_consent": True}, True, "cloud"),
            ("Explain the example API key: placeholder-secret", {"mode": "public", "cloud_consent": True}, True, "local"),
            ("Format the public example person@example.com", {"mode": "public", "cloud_consent": True}, True, "local"),
            (PRIVATE, {"mode": "mixed", "public_excerpt": EXCERPT, "cloud_consent": True}, True, "mixed"),
            (PRIVATE, {"mode": "mixed", "public_excerpt": EXCERPT}, True, "local"),
            (PRIVATE, {"mode": "mixed", "cloud_consent": True}, True, "local"),
            (PRIVATE, {"mode": "mixed", "public_excerpt": "Password: fake-example", "cloud_consent": True}, True, "local"),
        ]
        self.assertEqual(len(cases), 20)
        for prompt, fields, available, expected in cases:
            with self.subTest(prompt=prompt, fields=fields):
                self.assertEqual(decide(RouteRequest(text=prompt, **fields), available)[0], expected)

    def test_action_rejects_every_extra_argument_and_unknown_tools(self):
        with self.assertRaises(ValidationError):
            LocalAction.model_validate({"tool": "time", "arguments": {"shell": "whoami"}})
        with self.assertRaises(ValidationError):
            LocalAction.model_validate({"tool": "open_file", "arguments": {}})
        with self.assertRaises(ValidationError):
            Answer.read('{"answer":"ok","steps":[],"tool":"delete_file"}')
        with self.assertRaises(ValidationError):
            RouteRequest.model_validate({"text": PUBLIC, "cloud_consent": "true"})

    def test_clock_math_and_realtime_routing(self):
        fixed = dt.datetime(2026, 12, 31, 12, 0, 0)
        self.assertEqual(clock_reply("What is today is day?", fixed), "Today is Thursday, December 31, 2026.")
        self.assertEqual(clock_reply("What is to day's day?", fixed), "Today is Thursday, December 31, 2026.")
        self.assertEqual(clock_reply("What is today's date?", fixed), "Today is Thursday, December 31, 2026.")
        self.assertEqual(clock_reply("What is tomorrow's date?", fixed), "Tomorrow is Friday, January 1, 2027.")
        self.assertEqual(clock_reply("What was yesterday's date?", fixed), "Yesterday was Wednesday, December 30, 2026.")
        self.assertEqual(clock_reply("What is next month?", fixed), "Next month is January 2027.")
        self.assertEqual(clock_reply("What is next year?", fixed), "Next year is 2027.")
        self.assertEqual(clock_reply("What day is the day after tomorrow?", fixed),
                         "The day after tomorrow is Saturday, January 2, 2027.")
        self.assertIsNone(clock_reply("Today is my birthday", fixed))
        self.assertIsNone(clock_reply("What is time complexity?", fixed))

        self.assertEqual(safe_math_reply("What is 2.5 + 1?"), "2.5 + 1 equals 3.5.")
        self.assertEqual(safe_math_reply("What is 12 percent of 250?"), "(12 / 100) * 250 equals 30.")
        self.assertEqual(safe_math_reply("10 divided by 0"), "Division by zero is undefined.")
        self.assertEqual(safe_math_reply("What is the square root of 144?"), "The square root of 144 is 12.")
        for unsafe in ("__import__('os').system('echo hi')", "2 ** 99999", "open('/etc/passwd')", "What is 42?"):
            self.assertIsNone(safe_math_reply(unsafe), unsafe)

        self.assertIn("live internet data", unsupported_realtime_reply("What is the weather today?"))
        self.assertIsNone(unsupported_realtime_reply("Search Google for weather today"))

        for direct_q in ("What is today is day?", "What is tomorrow's date?", "What is 2.5 + 1?", "What is the weather today?"):
            with self.subTest(direct_q=direct_q):
                self.assertEqual(decide(RouteRequest(text=direct_q, mode="public", cloud_consent=True), True)[0], "direct")


class ProviderTests(unittest.IsolatedAsyncioTestCase):
    async def test_direct_calendar_and_math_skip_llm(self):
        router = self.router()
        router.cloud = AsyncMock()
        date_res = await router.run(RouteRequest(text="What is today is day?", voice="friday"))
        math_res = await router.run(RouteRequest(text="What is 15 * 8?", voice="jarvis"))
        live_res = await router.run(RouteRequest(text="What is the latest news?", voice="friday"))
        today = dt.datetime.now().strftime("%A, %B %d, %Y").replace(" 0", " ")
        self.assertEqual(date_res["attempts"], ["direct"])
        self.assertEqual(date_res["result"]["answer"], f"Today is {today}.")
        self.assertEqual(math_res["attempts"], ["direct"])
        self.assertEqual(math_res["result"]["answer"], "15 * 8 equals 120.")
        self.assertEqual(live_res["attempts"], ["direct"])
        self.assertIn("live internet data", live_res["result"]["answer"])
        router.local.assert_not_called()
        router.cloud.assert_not_called()
    async def test_streamed_answer_requires_a_valid_final_message(self):
        for done, extra in ((True, False), (False, False), (True, True)):
            with self.subTest(done=done, extra=extra):
                def ollama(req):
                    body = json.loads(req.content)
                    self.assertTrue(body["stream"])
                    self.assertEqual(body["options"]["num_gpu"],99)
                    self.assertFalse(body["think"])
                    parts = ['{"answer":"New', ' Delhi"', ',"tool":"run"}' if extra else '}']
                    return httpx.Response(200,text="\n".join(
                        json.dumps({"message":{"content":part},"done":done and i==2})
                        for i,part in enumerate(parts)))

                async with httpx.AsyncClient(base_url="http://localhost",transport=httpx.MockTransport(ollama)) as client:
                    router = Router(SimpleNamespace(model={}, client=client, vulkan=True),key="")
                    seen = []
                    result = await router.run(RouteRequest(text="What is the capital of India?"),seen.append)
                    self.assertEqual(seen,["New","New Delhi"])
                    self.assertEqual(result["ok"],done and not extra)
                    self.assertLessEqual(result["firstTextMs"],result["ms"])
                    self.assertNotIn("Delhi",json.dumps(result["usage"]))
                    if result["ok"]:
                        self.assertEqual(result["result"],{"answer":"New Delhi","steps":[]})
                    else:
                        self.assertIsNone(result["result"])

    async def test_failed_gpu_preload_defaults_to_cpu(self):
        client = AsyncMock()
        client.post.side_effect = httpx.ConnectError("not available")
        router = Router(SimpleNamespace(model={}, client=client, vulkan=True),key="")
        await router.warm()
        self.assertEqual(router.local_options()["num_gpu"],0)
        self.assertEqual(router.cloud_calls,0)

    async def test_study_stays_local_even_with_consent_or_a_command(self):
        router = self.router()
        router.cloud = AsyncMock()
        for text in ("time", "Explain a line from my notes"):
            response = await router.run(RouteRequest(text=text,mode="study",cloud_consent=True))
            self.assertEqual(response["attempts"],["local"])
            self.assertTrue(router.local.await_args.kwargs["study"])
        router.cloud.assert_not_called()

    def router(self, client=None):
        router = Router(SimpleNamespace(model={}, client=None), key="test-only", cloud_client=client)
        router.local = AsyncMock(return_value=Answer(answer="Local answer", steps=[]))
        return router

    async def test_only_approved_public_excerpt_leaves_for_mixed_route(self):
        seen = []
        def provider(req):
            seen.append(json.loads(req.content))
            return httpx.Response(200, json={"choices":[{"message":{"content":'{"answer":"Public advice","steps":[]}'}}],
                                             "usage":{"total_tokens":24}},
                                  headers={"x-ratelimit-remaining-requests":"7"})

        async with httpx.AsyncClient(transport=httpx.MockTransport(provider)) as cloud:
            router = self.router(cloud)
            response = await router.run(RouteRequest(text=PRIVATE, mode="mixed",
                                                     public_excerpt=EXCERPT, cloud_consent=True))
            self.assertEqual(response["attempts"], ["cloud", "local"])
            self.assertEqual(seen[0]["messages"][-1]["content"], EXCERPT)
            self.assertNotIn(PRIVATE, json.dumps(seen))
            self.assertEqual(seen[0]["response_format"]["type"], "json_schema")
            router.local.assert_awaited_once()
            self.assertIn(PRIVATE, router.local.await_args.args[0])
            self.assertNotIn(PRIVATE, json.dumps(response["usage"]))
            self.assertEqual(response["usage"]["cloudCalls"], 1)
            self.assertEqual(response["usage"]["cloudTokens"], 24)
            self.assertEqual(response["usage"]["cloudRemaining"], 7)

    async def test_quota_and_network_fall_back_once(self):
        for failure in ("quota", "network", "invalid"):
            with self.subTest(failure=failure):
                def provider(req):
                    if failure == "network":
                        raise httpx.ConnectError("offline", request=req)
                    if failure == "quota":
                        return httpx.Response(429, headers={"Retry-After":"30"})
                    return httpx.Response(200, json={"choices":[{"message":{"content":'{"tool":"run_cmd"}'}}]})

                async with httpx.AsyncClient(transport=httpx.MockTransport(provider)) as cloud:
                    router = self.router(cloud)
                    with patch("routing.run_action") as tool:
                        result = await router.run(RouteRequest(text=PUBLIC,mode="public",cloud_consent=True))
                        self.assertEqual(result["route"], "local")
                        self.assertEqual(result["attempts"], ["cloud", "local"])
                        self.assertEqual(result["usage"]["cloudCalls"], 1)
                        self.assertTrue(result["ok"])
                        router.local.assert_awaited_once_with(PUBLIC)
                        tool.assert_not_called()
                        if failure == "quota":
                            await router.run(RouteRequest(text=PUBLIC,mode="public",cloud_consent=True))
                            self.assertEqual(router.cloud_calls, 1)
                            self.assertEqual(router.inspect(RouteRequest(text=PUBLIC,mode="public",cloud_consent=True))[0], "local")

    async def test_direct_action_never_calls_providers(self):
        router = self.router()
        router.cloud = AsyncMock()
        with patch("routing.run_action", return_value="A time") as action:
            outcome = await router.run(RouteRequest(text="time",mode="public",cloud_consent=True))
        action.assert_called_once()
        router.local.assert_not_called()
        router.cloud.assert_not_called()
        self.assertEqual(outcome["attempts"], ["direct"])

    async def test_auth_and_service_failures_keep_provider_details_private(self):
        for code, reason in ((401, "rejected"), (403, "denied"), (503, "temporarily unavailable")):
            with self.subTest(code=code):
                transport = httpx.MockTransport(lambda req: httpx.Response(code, text="private provider details"))
                async with httpx.AsyncClient(transport=transport) as client:
                    router = self.router(client)
                    result = await router.run(RouteRequest(text=PUBLIC, mode="public", cloud_consent=True))
                    self.assertIn(reason, result["reason"])
                    self.assertEqual(result["attempts"], ["cloud", "local"])
                    self.assertNotIn("private provider details", json.dumps(result))
                    self.assertNotIn("test-only", json.dumps(result))
                    router.local.assert_awaited_once_with(PUBLIC)

    async def test_offline_and_missing_share_do_not_touch_cloud(self):
        router = self.router()
        router.cloud = AsyncMock()
        for request in (RouteRequest(text=PUBLIC,mode="public",cloud_consent=True,offline=True),
                        RouteRequest(text=PRIVATE,mode="mixed",public_excerpt=EXCERPT)):
            outcome = await router.run(request)
            self.assertEqual(outcome["route"], "local")
        router.cloud.assert_not_called()

    async def test_voice_identity_and_private_prompts_are_local(self):
        seen = []
        def local(req):
            seen.append(json.loads(req.content))
            return httpx.Response(200, json={"message":{"content":'{"answer":"Local answer","steps":[]}'}})

        async with httpx.AsyncClient(base_url="http://localhost",transport=httpx.MockTransport(local)) as client:
            router = Router(SimpleNamespace(model={}, client=client),key="test-only")
            router.cloud = AsyncMock()
            for name in ("jarvis", "friday"):
                result = await router.run(RouteRequest(text=PUBLIC, voice=name, mode="public",cloud_consent=True))
                self.assertEqual(result["attempts"], ["local"])
                self.assertIn(name.upper(),seen[-1]["messages"][0]["content"])
                self.assertNotIn(name, json.dumps(result["usage"]).lower())
            for text in ("Summarize my private notes", "Read my emails", "Keep this local"):
                self.assertEqual(router.inspect(RouteRequest(text=text,mode="public",cloud_consent=True))[0], "local")
            router.cloud.assert_not_called()
        with self.assertRaises(ValidationError):
            RouteRequest(text=PUBLIC,voice="unknown")
