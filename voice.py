"""Voice mode: python voice.py, then talk to the agent in Chrome."""
import json, os, re, secrets, subprocess, sys, webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

ROOT = Path(__file__).parent
PORT = 8765
TOKEN = secrets.token_hex(16)
pending = False  # True while waiting for "confirm send"

HELP = ("You can say: find jobs, list jobs, preview applications, send applications, check replies, "
        "report, what should I learn, skills for job 3, prepare job 3, message for job 3, mark job 3 interview, or open job 3.")
NUMBERS = {w: str(i) for i, w in enumerate(
    "zero one two three four five six seven eight nine ten eleven twelve".split())}

def run(*args):
    """Run an agent command. Any y/N question it asks is answered no."""
    r = subprocess.run([sys.executable, str(ROOT / "agent.py"), *args], input="n\n" * 100,
                       capture_output=True, text=True, encoding="utf-8", errors="replace",
                       env={**os.environ, "PYTHONIOENCODING": "utf-8"}, timeout=600)
    if r.returncode:
        return "That did not work. " + (r.stderr.strip().splitlines() or [r.stdout.strip()])[-1]
    return r.stdout.strip() or "Done. Nothing new to report."

def handle(text):
    global pending
    t = " ".join(NUMBERS.get(w, w) for w in re.findall(r"[a-z0-9]+", text.lower()))
    num = re.search(r"\d+", t)
    n = num.group() if num else None
    was_pending, pending = pending, False
    if was_pending:
        return run("auto", "--send") if t == "confirm send" else "Cancelled. Nothing was sent."
    if "send" in t and "appl" in t:
        preview = run("auto")
        pending = True
        return preview + "\n\nThis also sends due follow-ups. Say confirm send to go ahead, or anything else to cancel."
    if "preview" in t:
        return run("auto")
    if re.search(r"\b(find|search)\b", t):
        return run("search")
    if "repl" in t or "follow" in t:
        return run("followup")
    if "learn" in t:
        return run("learn")
    if "report" in t:
        return run("report")
    if n:
        status = re.search(r"\b(applied|replied|interview|offer|rejected|skipped)\b", t)
        if "mark" in t and status:
            return run("status", n, status.group())
        for word, cmd in (("skill", "gap"), ("prep", "prep"), ("message", "outreach")):
            if word in t:
                return run(cmd, n)
        if "open" in t:
            found = re.search(rf"^\s*{n}\s.*$", run("list"), re.M)
            if not found:
                return "I could not find that job."
            import agent
            c = agent.db()
            webbrowser.open(agent.get(c, int(n))["url"])
            c.close()
            return f"Opened job {n}."
    if "list" in t or "show" in t:
        return run("list")
    return HELP

PAGE = """<!doctype html><meta charset="utf-8"><meta name="color-scheme" content="light dark"><title>Job Agent</title>
<body style="font-family:sans-serif;max-width:700px;margin:2em auto;padding:0 1em">
<h2>Job Agent</h2>
<button id="mic" style="font-size:1.3em">Speak</button> <button id="stop">Stop talking</button>
<p><input id="box" placeholder="or type a command" style="width:100%"></p>
<pre id="log" style="white-space:pre-wrap"></pre>
<script>
const log = document.getElementById('log'), box = document.getElementById('box'), mic = document.getElementById('mic');
function add(t) { log.textContent = t + '\\n\\n' + log.textContent; }
function say(t) {
  speechSynthesis.cancel();
  const short = t.replace(/https?:\\S+/g, '').split('\\n').filter(Boolean).slice(0, 8).join('. ');
  speechSynthesis.speak(new SpeechSynthesisUtterance(short));
}
let busy = false;
async function send(text) {
  if (busy) return;
  busy = true; add('You: ' + text + '\\nWorking...');
  try {
    const r = await fetch('/cmd', {method: 'POST', headers: {'X-Token': '__TOKEN__'}, body: JSON.stringify({text})});
    const d = await r.json(); add(d.reply); say(d.reply);
  } catch (e) { add('Could not reach the agent. Is voice.py still running?'); }
  busy = false;
}
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (!SR) { mic.disabled = true; add('Voice input needs Chrome or Edge. You can still type.'); }
else {
  const rec = new SR(); rec.lang = 'en-IN';
  rec.onresult = e => send(e.results[0][0].transcript);
  rec.onerror = e => add('Microphone problem: ' + e.error);
  rec.onend = () => mic.textContent = 'Speak';
  mic.onclick = () => { speechSynthesis.cancel(); mic.textContent = 'Listening...'; rec.start(); };
}
document.getElementById('stop').onclick = () => speechSynthesis.cancel();
box.onkeydown = e => { if (e.key === 'Enter' && box.value) { send(box.value); box.value = ''; } };
</script>"""

class Handler(BaseHTTPRequestHandler):
    def reply(self, code, body, kind):
        data = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def local(self):  # blocks other websites pretending to be this one
        return self.headers.get("Host") in (f"localhost:{PORT}", f"127.0.0.1:{PORT}")

    def do_GET(self):
        if not self.local() or self.path != "/":
            return self.reply(404, "Not found", "text/plain")
        self.reply(200, PAGE.replace("__TOKEN__", TOKEN), "text/html")

    def do_POST(self):
        if not self.local() or self.headers.get("X-Token") != TOKEN:
            return self.reply(403, "Forbidden", "text/plain")
        try:
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            answer = handle(body["text"])
        except Exception as e:
            answer = f"Something went wrong: {e}"
        self.reply(200, json.dumps({"reply": answer}), "application/json")

if __name__ == "__main__":
    server = HTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Voice mode at http://localhost:{PORT} - press Ctrl+C to stop")
    webbrowser.open(f"http://localhost:{PORT}")
    server.serve_forever()
