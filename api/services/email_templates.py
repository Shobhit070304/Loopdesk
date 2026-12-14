"""Small, email-client-safe templates for customer replies."""

from html import escape


def customer_reply_html(message: str, sender_name: str = "Loopdesk Support") -> str:
    safe_message = "<br>".join(escape(part) for part in message.splitlines())
    safe_name = escape(sender_name)
    return f"""<!doctype html>
<html><body style="margin:0;background:#f5f6fa;font-family:Arial,Helvetica,sans-serif;color:#202331">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 12px;background:#f5f6fa">
    <tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fff;border:1px solid #e8e9ef;border-radius:14px">
      <tr><td style="padding:24px 30px;border-bottom:1px solid #ececf1;font-size:15px;font-weight:700;color:#24253a">{safe_name}</td></tr>
      <tr><td style="padding:28px 30px;font-size:15px;line-height:1.75">{safe_message}</td></tr>
      <tr><td style="padding:18px 30px;border-top:1px solid #ececf1;color:#7c8090;font-size:12px;line-height:1.6">This response was prepared using the support team's current policy information.</td></tr>
    </table></td></tr>
  </table>
</body></html>"""
