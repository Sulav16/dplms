import base64
from email.message import EmailMessage
import os
import smtplib
import urllib.parse
import urllib.request


def send_email_notification(
    to_email: str, subject: str, body: str
) -> tuple[bool, str | None]:
    host = os.getenv("SMTP_HOST", "smtp.gmail.com")
    port = int(os.getenv("SMTP_PORT", "587"))
    user = os.getenv("SMTP_USER", "karuna.subedi.karuna@gmail.com")
    password = os.getenv("SMTP_PASSWORD")
    sender = os.getenv("EMAIL_FROM", f"DPLMS Alerts <{user}>")

    if not user or not password:
        return (
            False,
            "SMTP_PASSWORD is not set in backend/.env (use a Gmail App Password).",
        )

    try:
        msg = EmailMessage()
        msg["From"] = sender
        msg["To"] = to_email
        msg["Subject"] = subject
        msg.set_content(body)

        with smtplib.SMTP(host, port, timeout=15) as server:
            server.starttls()
            server.login(user, password)
            server.send_message(msg)
        return True, None
    except Exception as exc:
        return False, str(exc)


def send_sms_notification(
    to_phone: str, message: str
) -> tuple[bool, str | None]:
    sid = os.getenv("TWILIO_ACCOUNT_SID")
    token = os.getenv("TWILIO_AUTH_TOKEN")
    from_number = os.getenv("TWILIO_FROM_NUMBER", "+9779845995977")

    if not sid or not token or not from_number:
        return (
            False,
            "Twilio SMS credentials (TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN) are not set in backend/.env.",
        )

    try:
        url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
        data = urllib.parse.urlencode({
            "To": to_phone,
            "From": from_number,
            "Body": message,
        }).encode()
        auth = base64.b64encode(f"{sid}:{token}".encode()).decode()
        req = urllib.request.Request(
            url,
            data=data,
            headers={"Authorization": f"Basic {auth}"},
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            if 200 <= resp.status < 300:
                return True, None
            return False, f"SMS API returned HTTP {resp.status}"
    except Exception as exc:
        return False, str(exc)