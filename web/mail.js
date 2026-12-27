// Sends through Brevo's HTTPS API (free Render services block SMTP).
async function send({ to, subject, text, replyTo, attachment }) {
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ sender: { email: process.env.MAIL_FROM, name: 'Job Agent' }, to: [{ email: to }],
      subject, textContent: text, ...(replyTo && { replyTo: { email: replyTo } }),
      ...(attachment && { attachment: [{ name: 'resume.pdf', content: attachment.toString('base64') }] }) }),
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`Email service returned ${r.status}`);
}
const ready = () => Boolean(process.env.BREVO_API_KEY && process.env.MAIL_FROM);
module.exports = { send, ready };
