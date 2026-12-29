import json
import unittest
from unittest.mock import patch

import httpx
import server
from approval import ApprovalEngine
from intent import ConversationContext


class ReviewRoutes(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        origin = "http://127.0.0.1:48482"
        self.enterContext(patch.object(server, "origin", origin, create=True))
        self.enterContext(patch.object(server, "approvals", ApprovalEngine()))
        self.enterContext(patch.object(server, "conversation", ConversationContext()))
        self.enterContext(patch.dict(server.os.environ, {"JARVIS_ACTION_PREVIEW": "0"}))
        self.execute = self.enterContext(patch.object(server, "execute_intent", return_value={"message": "Simulated action"}))
        self.client = await self.enterAsyncContext(httpx.AsyncClient(
            transport=httpx.ASGITransport(app=server.app), base_url=origin,
            headers={"Origin": origin, "Authorization": "Bearer " + server.token},
        ))

    async def test_all_input_phrases_preview_without_os_calls(self):
        from intent import execute_intent
        self.execute.side_effect = execute_intent
        from input_actions import available_actions
        catalogue = (await self.client.post('/voice/input-actions')).json()['actions']
        self.assertEqual(catalogue, available_actions())
        self.assertGreaterEqual(len(set(catalogue)), 200)
        with patch('input_actions._send_inputs') as send, patch('input_actions._key_combo') as keys:
            for phrase in catalogue:
                resp = await self.client.post('/voice/command', json={'text':phrase, 'preview':True})
                self.assertEqual(resp.json()['kind'], 'preview', phrase)
            send.assert_not_called()
            keys.assert_not_called()

    def test_stop_fast_path(self):
        for value in ('Jarvis, stop', 'Friday stop talking', 'stop, Friday', 'stop speaking now'):
            self.assertTrue(server._is_stop_phrase(value), value)
        self.assertFalse(server._is_stop_phrase('stop laughing at this'))

    def test_explicit_editor_and_focus_change(self):
        from input_actions import execute_input_action
        with patch('windows_control.windows',return_value=[42]), patch('windows_control.raise_window') as focus, \
             patch('windows_control.process_name',side_effect=lambda h:'notepad.exe' if h==42 else 'cmd.exe'), \
             patch('input_actions.win32gui.GetForegroundWindow',side_effect=[17,42,17,18,17]), \
             patch('input_actions._type_unicode') as send:
            self.assertEqual(execute_input_action('Write this in Notepad: Abc, 123!')['kind'],'input')
            focus.assert_called_once_with(42)
            self.assertEqual(execute_input_action('Write hi in Notepad')['kind'],'clarify')
            self.assertEqual(execute_input_action('write hello')['kind'],'clarify')
            send.assert_called_once_with('Abc, 123!')

    def test_window_specific_key_sequences(self):
        import input_actions as a
        with patch('input_actions.win32gui.GetForegroundWindow',return_value=7), \
             patch('windows_control.process_name',return_value='notepad.exe') as process, \
             patch('input_actions._send_inputs') as send:
            self.assertEqual(a.execute_input_action('select line')['kind'],'input')
            self.assertEqual([[e.u.ki.wVk for e in args.args[0]] for args in send.call_args_list],
                             [[a.VK_HOME]*2,[a.VK_SHIFT,a.VK_END,a.VK_END,a.VK_SHIFT]])
            send.reset_mock()
            process.return_value='cmd.exe'
            self.assertEqual(a.execute_input_action('press enter')['kind'],'clarify')
            send.assert_not_called()
            process.return_value='chrome.exe'
            self.assertEqual(a.execute_input_action('duplicate tab')['kind'],'input')
            self.assertEqual(send.call_count,2)

    def test_unicode_key_units(self):
        import input_actions
        with patch('input_actions._send_inputs') as send:
            input_actions._type_unicode('a' + chr(0x1F600))
            events = send.call_args.args[0]
            self.assertEqual([e.u.ki.wScan for e in events[::2]], [97,0xD83D,0xDE00])

    async def test_batch_close_requires_exact_ticket(self):
        response = await self.client.post("/voice/command", json={"text": "Close Calculator and Notepad", "preview": False})
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["kind"], "confirm", body)
        self.execute.assert_not_called()
        ticket = body["review"]["id"]
        invalid = await self.client.post("/voice/decision", json={"id": ticket, "text": "yes", "target": "Chrome"})
        self.assertEqual(invalid.status_code, 422)
        self.execute.assert_not_called()
        for _ in range(2):
            await self.client.post("/voice/decision", json={"id": ticket, "text": "yes"})
        self.execute.assert_called_once()
        self.assertEqual(self.execute.call_args.args[0].action, "close")

    async def test_replaced_draft_cannot_authorize_new_payload(self):
        draft = {"service": "Gmail", "recipient": "tutor@example.org", "subject": "Circuit", "content": "First"}
        first = (await self.client.post("/voice/review", json=draft)).json()
        draft["content"] = "Changed"
        second = (await self.client.post("/voice/review", json=draft)).json()
        rejected = await self.client.post("/voice/decision", json={"id": first["id"], "text": "yes"})
        self.assertNotIn("task", rejected.json())
        allowed = await self.client.post("/voice/decision", json={"id": second["id"], "text": "yes, confirm"})
        self.assertEqual(allowed.json()["task"], draft)
        self.execute.assert_not_called()

    async def test_copy_fields_are_reviewed_and_single_use(self):
        draft = dict(service="Gmail", recipient="to@example.org", subject="Notes",
                     cc="a+b@example.org", bcc="b@example.org", content="Line one\n\nLine two & three")
        for change in [dict(cc="not email"), dict(bcc="b@example.org\nTo:bad"), dict(content="x"*801),
                       dict(service="WhatsApp", recipient="1234567890")]:
            self.assertEqual((await self.client.post("/voice/review", json=draft | change)).status_code, 422)
        ticket = (await self.client.post("/voice/review", json=draft)).json()
        self.assertEqual(ticket["parameters"]["bcc"],draft["bcc"])
        decision = dict(id=ticket["id"], text="yes confirm")
        self.assertEqual((await self.client.post("/voice/decision", json=decision)).json()["task"],draft)
        self.assertNotIn("task",(await self.client.post("/voice/decision", json=decision)).json())

    async def test_invalid_draft_and_foreign_origin(self):
        invalid = {"service":"Gmail", "recipient":"missing", "subject":"Question", "content":"Problem"}
        self.assertEqual((await self.client.post("/voice/review", json=invalid)).status_code, 422)
        self.assertEqual((await self.client.post("/voice/decision", headers={"Origin":"https://example.org"},
                                                  content=json.dumps({"id":"fake", "text":"yes"}))).status_code, 403)
        self.execute.assert_not_called()

    async def test_diagram_route_rejects_invalid_bytes(self):
        self.assertEqual((await self.client.post("/study/diagram", content=b"not an image")).status_code, 422)
        self.execute.assert_not_called()
