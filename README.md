# Job Agent

Finds jobs matching your requirements, drafts applications, sends them after you approve, and follows up.
Needs Python 3.10+, no packages.

## Setup (Windows)
1. Edit `config.json` (name, roles, skills, locations).
2. Add `resume.txt` (plain text) and `resume.pdf` here.
3. `copy .env.example .env`, then fill in a Gmail App Password (requires 2-Step Verification).

## Daily use
    python agent.py search
    python agent.py contact 3 hr@company.com
    python agent.py apply 3
    python agent.py followup

`greenhouse` / `lever` in config take company board names, e.g. the `xyz` in `jobs.lever.co/xyz`.
