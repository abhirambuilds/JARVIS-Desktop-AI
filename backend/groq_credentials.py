"""Keep the optional Groq key in this user's Windows Credential Manager."""

from getpass import getpass
import sys

TARGET = "JARVIS-Desktop-AI/Groq"


def read_key():
    try:
        import pywintypes
        import win32cred
    except ImportError:
        return ""
    try:
        credential = win32cred.CredRead(TARGET, win32cred.CRED_TYPE_GENERIC)
        return credential["CredentialBlob"].decode("utf-16-le").strip()
    except (pywintypes.error, UnicodeError):
        return ""


def configure():
    import win32cred

    if not sys.stdin.isatty():
        raise SystemExit("Open Configure Groq.cmd in a terminal to enter a key.")
    key = getpass("Groq API key (hidden, leave blank to cancel): ").strip()
    if not key:
        return
    if not key.startswith("gsk_") or not key.isascii() or not key.isprintable() or " " in key:
        raise SystemExit("Invalid key format. No changes were made.")
    win32cred.CredWrite({
        "Type": win32cred.CRED_TYPE_GENERIC,
        "TargetName": TARGET,
        "UserName": "Groq",
        "CredentialBlob": key,
        "Persist": win32cred.CRED_PERSIST_LOCAL_MACHINE,
    })
    if read_key() != key:
        raise SystemExit("Could not verify the saved credential.")
    print("Saved in Windows Credential Manager. Restart JARVIS to use it.")


if __name__ == "__main__":
    configure()
