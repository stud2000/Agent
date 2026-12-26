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

## More commands
    python agent.py resume                       # add skills found in resume.txt
    python agent.py add "LINK" "Company" "Title" --desc job.txt
    python agent.py gap 3                        # skills the job asks for that you lack
    python agent.py outreach 3                   # recruiter note and LinkedIn search
    python agent.py prep 3                       # interview questions
    python agent.py status 3 interview
    python agent.py report                       # summary and applications.csv

## Automatic mode
    python agent.py auto          # preview, sends nothing
    python agent.py auto --send   # applies by email, follows up, emails you a report
Run it daily at 10:00 (use your folder's real path):

    schtasks /create /tn JobAgent /sc daily /st 10:00 /tr "C:\path\to\Agent\run_daily.bat"

Jobs from [Himalayas](https://himalayas.app) and [Remotive](https://remotive.com).

## Voice mode
    python voice.py
Opens in Chrome. Click Speak and say "help". Chrome sends the audio to Google for recognition.

## What to learn next
    python agent.py learn
