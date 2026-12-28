import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

from desktop_actions import ALIASES, DesktopActions, destination, launch, parse_command


class DesktopCommandTests(unittest.TestCase):
    def test_whatsapp_transcriptions_only_as_launch_targets(self):
        for name in ("Whats App", "what's app", "What app", "Whatsap", "What's up", "WhatsApp app"):
            self.assertEqual(parse_command("Open " + name).target, ALIASES["whatsapp"])
            self.assertIsNone(parse_command(name))
        self.assertEqual(parse_command("Search Google for what's up").query, "what's up")

    @patch("desktop_actions.launch")
    def test_controls_for_every_destination(self, launch):
        desktop = DesktopActions()
        for target in set(ALIASES.values()):
            for verb in ("close","minimize","maximize","restore","focus"):
                result = desktop.run(verb + " " + target.name, True)
                self.assertEqual(result["message"], f"Preview only. {verb.capitalize()} {target.name}.")
        self.assertEqual(desktop.run("close study material")["kind"], "window")
        self.assertEqual(desktop.run("close Calculator and Notepad", True)["kind"], "batch")
        self.assertEqual(desktop.run("close Calculator and delete files")["kind"], "clarify")
        launch.assert_not_called()

    def test_browser_host_match(self):
        from windows_control import at_site
        self.assertTrue(at_site("mail.google.com/mail/u/0", ALIASES["gmail"].url))
        self.assertTrue(at_site("www.google.com/maps/place/London", ALIASES["maps"].url))
        self.assertFalse(at_site("www.google.com/maps/place/London", ALIASES["google"].url))
        self.assertFalse(at_site("mail.google.com.example.org", ALIASES["gmail"].url))
        self.assertFalse(at_site("https://mail.google.com@other.org/", ALIASES["gmail"].url))

    def test_twenty_intended_destinations(self):
        cases = {
            "Open Chat GPT.": "ChatGPT",
            "Open ChatGPT web": "ChatGPT web",
            "Open mail": "Gmail",
            "Open G Mail": "Gmail",
            "Go to chess dot com": "Chess.com",
            "Launch Chess.com.": "Chess.com",
            "Switch back to V S Code": "VS Code",
            "Could you open WhatsApp please?": "WhatsApp",
            "Open Google Chrome": "Chrome",
            "Open my files": "File Explorer",
            "Please launch the calculator": "Calculator",
            "Open Google Calendar": "Google Calendar",
            "Open You Tube": "YouTube",
            "Open Google and search for differential equations": "Google",
            "Search Google for heat transfer": "Google",
            "Open study material": "Study material",
            "Open my lecture slides": "Study material",
            "Open Power Point": "PowerPoint",
            "Open note pad": "Notepad",
            "Open Claude": "Claude",
        }
        self.assertEqual(len(cases),20)
        for phrase, expected in cases.items():
            with self.subTest(phrase=phrase):
                self.assertEqual(parse_command(phrase).target.name,expected)
        for target in set(ALIASES.values()):
            self.assertEqual(parse_command("Open " + target.name).target,target)

    @patch("desktop_actions.launch")
    def test_no_guessing_or_command_execution(self, run):
        desktop = DesktopActions()
        for text in ["Open code", "open messages", "open https://example.org", "Open calculator & shutdown",
                     "Open Gmail and send a message", "Open an unknown app", "search Google for",
                     "Search for password: sample", "Open C:\\private.pdf"]:
            self.assertEqual(desktop.run(text)["kind"],"clarify",text)
        self.assertEqual(desktop.run("Why is the sky blue?")["kind"],"question")
        self.assertEqual(desktop.run("Open PDF")["kind"],"picker")
        self.assertEqual(desktop.run("Open PDF", True)["kind"],"preview")
        self.assertEqual(desktop.run("Open Calculator", True)["kind"],"preview")
        run.assert_not_called()

    @patch("desktop_actions.subprocess.Popen")
    @patch("desktop_actions.executable",return_value=Path("chrome.exe"))
    def test_search_is_one_encoded_argument(self, _, popen):
        topic = "C++ & RLC circuits #2 / ΔV"
        cmd = parse_command("Open Google and search for " + topic)
        url = urlparse(destination(cmd))
        self.assertEqual((url.scheme,url.netloc,url.path),("https","www.google.com","/search"))
        self.assertEqual(parse_qs(url.query),{"q":[topic]})
        launch(cmd)
        self.assertEqual(popen.call_args.args[0],["chrome.exe",destination(cmd)])
        self.assertFalse(popen.call_args.kwargs["shell"])
        self.assertNotIn("GROQ_API_KEY",popen.call_args.kwargs["env"])

    @patch("desktop_actions.launch",return_value="Opening Calculator.")
    def test_repeated_requests_are_suppressed(self, run):
        desktop = DesktopActions()
        self.assertEqual(desktop.run("Open Calculator")["kind"],"launch")
        self.assertEqual(desktop.run("Launch calc")["kind"],"duplicate")
        run.assert_called_once()

    @patch("desktop_actions.subprocess.Popen")
    @patch("desktop_actions.focus_window",return_value=True)
    def test_reuse_window(self, focus, popen):
        self.assertIn("in front",launch(parse_command("Open calculator")))
        focus.assert_called_once_with("calculator")
        popen.assert_not_called()

    @patch("desktop_actions.media_command", return_value="Done.")
    def test_natural_variations_office_aliases_and_media(self, media):
        desktop = DesktopActions()
        self.assertEqual(parse_command("Bring up Calculator").target, ALIASES["calculator"])
        self.assertEqual(parse_command("Bring back Calculator").target, ALIASES["calculator"])
        self.assertEqual(parse_command("Can you open WhatsApp?").target, ALIASES["whatsapp"])
        self.assertEqual(parse_command("Please close Notepad").verb, "close")
        self.assertEqual(parse_command("Switch back to Chrome").verb, "focus")
        self.assertEqual(parse_command("Open MS Word").target, ALIASES["word"])
        self.assertEqual(parse_command("Open MS Excel").target, ALIASES["excel"])
        self.assertEqual(parse_command("Open MS PowerPoint").target, ALIASES["powerpoint"])
        self.assertEqual(parse_command("Open MS Paint").target, ALIASES["paint"])
        self.assertEqual(parse_command("Open Spotify").target, ALIASES["spotify"])
        self.assertEqual(parse_command("Open Gemini").target, ALIASES["gemini"])
        self.assertEqual(parse_command("Open GitHub").target, ALIASES["github"])
        self.assertEqual(parse_command("Open LinkedIn").target, ALIASES["linkedin"])
        self.assertEqual(parse_command("Open Google Drive").target, ALIASES["drive"])
        self.assertEqual(parse_command("Open Maps").target, ALIASES["maps"])
        self.assertEqual(parse_command("Search YouTube for engineering mathematics").query, "engineering mathematics")
        self.assertEqual(desktop.run("Please open Calculator and Notepad", True)["kind"], "batch")
        self.assertEqual(desktop.run("Maximize Calculator and Notepad", True)["kind"], "batch")
        for phrase in ("Increase volume", "Turn down the volume", "Mute audio", "Unmute", "Next song", "Previous song"):
            self.assertEqual(desktop.run(phrase, True)["kind"], "preview", phrase)
        self.assertEqual(desktop.run("Increase volume", False)["kind"], "media")
        media.assert_called_once_with("increase volume")
