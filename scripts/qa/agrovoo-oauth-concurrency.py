"""Run only against the disposable CI database; never a Supabase project."""
import os
import sys
import runpy
import subprocess
import time
from pathlib import Path

if os.environ.get("PGDATABASE") != "agrovoo_oauth_ci":
    raise SystemExit("Refusing a database other than agrovoo_oauth_ci")

def query(sql, check=True):
    return subprocess.run(["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose", "-c", sql],
                          text=True, capture_output=True, check=check)

# Opt-in: reuse the same disposable DB, psql processes and query helper.
# Does not execute the previous index-only test or the 15 approved unit tests.
if sys.argv[1:] == ["--transactional"]:
    if os.environ.get("PGHOST") not in ("127.0.0.1", "localhost"):
        raise SystemExit("Transactional tests require a loopback disposable server")
    runpy.run_path("scripts/qa/agrovoo-oauth-transactional.py", init_globals={"query": query})
    raise SystemExit(0)

# Minimal fixture, not a productive schema migration.
query("""CREATE TABLE public.agrodoc_cloud_connections (
 id bigserial primary key, owner_type text not null, owner_id text not null,
 provider text not null, account_subject text,
 unique(owner_type,owner_id,provider));""")
proposal = Path("docs/AGROVOO-OAUTH-UNIQUE-PROPOSAL.sql").read_text()
query(proposal)

first = subprocess.Popen(
 ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1"],
 text=True, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
try:
    first.stdin.write("""BEGIN; INSERT INTO public.agrodoc_cloud_connections
    (owner_type,owner_id,provider,account_subject)
    VALUES ('empresa','test-A','google_drive','test-shared');
    SELECT 'first-written';
""")
    first.stdin.flush()
    assert first.stdout.readline().strip() == "first-written"
    second = subprocess.Popen(
      ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose", "-c",
       """INSERT INTO public.agrodoc_cloud_connections
       (owner_type,owner_id,provider,account_subject)
       VALUES ('empresa','test-B','google_drive','test-shared');"""],
      env={**os.environ, "PGAPPNAME":"agrovoo-oauth-second"},
      text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    locked = False
    for _ in range(100):
        if query("SELECT count(*) FROM pg_stat_activity WHERE application_name='agrovoo-oauth-second' AND wait_event_type='Lock'").stdout.strip() == "1":
            locked = True
            break
        time.sleep(0.05)
    assert locked, "Second transaction did not wait on the uncommitted identity"
    first.stdin.write("COMMIT;\n")
    first.stdin.close()
    first.stdin = None
    _, first_error = first.communicate(timeout=15)
    _, second_error = second.communicate(timeout=15)
    assert first.returncode == 0, first_error
    assert second.returncode != 0 and "23505" in second_error, second_error
    assert query("SELECT count(*) FROM public.agrodoc_cloud_connections WHERE account_subject='test-shared'").stdout.strip() == "1"
    query("""INSERT INTO public.agrodoc_cloud_connections
    (owner_type,owner_id,provider,account_subject)
    VALUES ('empresa','test-A','google_drive','test-shared')
    ON CONFLICT(owner_type,owner_id,provider) DO UPDATE SET account_subject=excluded.account_subject;""")
    query("""INSERT INTO public.agrodoc_cloud_connections
    (owner_type,owner_id,provider,account_subject)
    VALUES ('empresa','test-B','google_drive','test-distinct');""")
    assert query("SELECT count(*) FROM public.agrodoc_cloud_connections").stdout.strip() == "2"
    print("PASS: concurrent distinct scopes/same identity -> one winner, one SQLSTATE 23505; same-scope reconnect and distinct identity preserved.")
finally:
    if first.poll() is None:
        first.kill()
    if "second" in locals() and second.poll() is None:
        second.kill()
    query("DROP TABLE public.agrodoc_cloud_connections")
