"""Every workflow file is readable YAML with jobs in it. Run by checks.yml. Exits 1 on any that isn't.

A malformed one never starts, so it can't say so itself (Dec 27, 2026: the weekly backup nearly went in that way).
"""
import glob
import sys

import yaml


def problem(text):
    try:
        d = yaml.safe_load(text)
    except yaml.YAMLError as e:
        return " ".join(str(e).split())
    if not isinstance(d, dict) or not isinstance(d.get("jobs"), dict) or not d["jobs"]:
        return "no jobs in it"
    if not (d.get("on") or d.get(True)):  # YAML reads a bare "on" as true
        return "nothing starts it"
    return None


planted = {
    "a colon in an unquoted value": "on: push\njobs:\n  a:\n    env:\n      T: ${{ x && 'one: two' }}\n",
    "no jobs": "on: push\n",
    "no start": "jobs:\n  a: {}\n",
}
missed = [name for name, text in planted.items() if problem(text) is None]
if missed or problem("on: push\njobs:\n  a:\n    env:\n      T: \"${{ x && 'one: two' }}\"\n"):
    sys.exit(f"The check is broken. Planted problems missed: {missed or 'none, but it refused a good file'}")
files = sorted(glob.glob(".github/workflows/*.y*ml"))
bad = [(f, p) for f in files if (p := problem(open(f, encoding="utf-8").read()))]
for f, p in bad:
    print(f"::error file={f}::{p}")
print(f"{len(files)} workflow files, {len(bad)} can't be used. Planted problems caught: {len(planted)} of {len(planted)}.")
sys.exit(1 if bad or not files else 0)
