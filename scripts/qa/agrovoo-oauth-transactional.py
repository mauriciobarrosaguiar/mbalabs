"""Opt-in real PostgreSQL cases; invoked by agrovoo-oauth-concurrency.py.
Only disposable loopback agrovoo_oauth_ci. No Supabase or external accounts.
"""
import json
import os
from pathlib import Path
import selectors
import subprocess
import time

if 'query' not in globals():
    raise SystemExit('Use agrovoo-oauth-concurrency.py --transactional')

A='00000000-0000-4000-8000-000000000001'
B='00000000-0000-4000-8000-000000000002'
SUBJECT='qa-fake-identity'
results=[]

def literal(value):
    return "'"+json.dumps(value).replace("'", "''")+"'::jsonb"

def bind(owner, grant=None, **fields):
    c=dict(owner_type='empresa',owner_id=owner,provider='google_drive',
           account_subject=SUBJECT,created_by=owner,
           access_token_encrypted='qa-fake-access',refresh_token_encrypted='qa-fake-refresh')
    c.update(fields)
    return 'SELECT public.agrodoc_bind_google_identity('+literal(c)+','+literal(grant)+');'

def reset():
    query('TRUNCATE agrodoc_cloud_events,agrodoc_cloud_files,agrodoc_cloud_folders,agrodoc_cloud_connections RESTART IDENTITY;')

def grant():
    return json.loads(query("""SELECT json_build_object(
      'purpose','google-identity-transfer','sourceId',id,'sourceVersion',updated_at,
      'sourceOwnerType',owner_type,'sourceOwnerId',owner_id,'targetOwnerType','empresa',
      'targetOwnerId','"""+B+"""','subject',account_subject,'actorId',owner_id,
      'expires',extract(epoch FROM clock_timestamp())*1000+300000)
      FROM agrodoc_cloud_connections WHERE owner_id='"""+A+"';").stdout)

def snapshot():
    return query("""SELECT json_build_object(
      'connections',(SELECT coalesce(json_agg(c ORDER BY owner_id),'[]') FROM agrodoc_cloud_connections c),
      'files',(SELECT coalesce(json_agg(f ORDER BY id),'[]') FROM agrodoc_cloud_files f),
      'folders',(SELECT coalesce(json_agg(f ORDER BY id),'[]') FROM agrodoc_cloud_folders f),
      'events',(SELECT coalesce(json_agg(e ORDER BY id),'[]') FROM agrodoc_cloud_events e));""").stdout

def assert_snapshot(expected):
    assert snapshot()==expected, "Uncommitted transfer became visible"

def setup_source():
    reset()
    query(bind(A))
    query("""INSERT INTO agrodoc_cloud_files(owner_type,owner_id,os_id,category,original_name,mime_type,size_bytes,uploaded_by,status)
      VALUES('empresa','"""+A+"""','qa-os','map','qa-fake.pdf','application/pdf',1,'"""+A+"""','synced');
      INSERT INTO agrodoc_cloud_folders(owner_type,owner_id,provider,folder_key,provider_folder_id)
      VALUES('empresa','"""+A+"""','google_drive','qa-original-folder','qa-fake-folder');""")
    return grant()

def count(sql):
    return int(query(sql).stdout.strip())

def invariant(owner):
    assert count("SELECT count(*) FROM agrodoc_cloud_connections WHERE account_subject='"+SUBJECT+"'")==1
    assert query("SELECT owner_id FROM agrodoc_cloud_connections WHERE account_subject='"+SUBJECT+"'").stdout.strip()==owner

def read_marker(proc):
    # select + unbuffered raw pipe avoids indefinite readline and enforces a timeout.
    selector=selectors.DefaultSelector()
    selector.register(proc.stdout,selectors.EVENT_READ)
    data=b''
    deadline=time.monotonic()+5
    try:
        while time.monotonic()<deadline:
            if selector.select(.1):
                part=os.read(proc.stdout.fileno(),4096)
                if not part: break
                data+=part
                for line in data.splitlines():
                    if line.startswith(b'qa-ready:'): return int(line.split(b':')[1])
        raise AssertionError('First transaction did not reach controlled barrier')
    finally: selector.close()

def race(first_sql,second_sql,finish='COMMIT',expected=None,observer=None):
    args=['psql','-X','-qAt','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose']
    first=subprocess.Popen(args,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    second=None
    try:
        first.stdin.write(("BEGIN; SET LOCAL ROLE service_role; "+first_sql+" SELECT 'qa-ready:'||pg_backend_pid();\n").encode())
        first.stdin.flush()
        first_pid=read_marker(first)
        second=subprocess.Popen(args+['-c','SET ROLE service_role; '+second_sql],
            env={**os.environ,'PGAPPNAME':'agrovoo-oauth-transactional-second'},stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        deadline=time.monotonic()+2
        locked=False
        while time.monotonic()<deadline:
            state=query("SELECT pid FROM pg_stat_activity WHERE application_name='agrovoo-oauth-transactional-second' AND wait_event_type='Lock' AND wait_event='advisory' AND "+str(first_pid)+"=ANY(pg_blocking_pids(pid))").stdout.strip()
            if state:
                assert int(state)!=first_pid
                locked=True
                break
            time.sleep(.02)
        assert locked, 'Independent second backend did not wait for advisory lock'
        if observer: observer()
        first.stdin.write((finish+';\n').encode())
        first.stdin.close();first.stdin=None
        _,err1=first.communicate(timeout=10)
        _,err2=second.communicate(timeout=10)
        assert first.returncode==0,err1.decode()
        if expected:
            assert second.returncode!=0 and expected in err2.decode(),err2.decode()
        else: assert second.returncode==0,err2.decode()
    finally:
        for proc in (first,second):
            if proc and proc.poll() is None:
                proc.kill();proc.communicate()

# Minimal fixture with the connection columns used by the original schema/RPC.
# This is test setup, not execution of a repository migration.
query("""DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;
CREATE TABLE agrodoc_cloud_connections(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner_type text NOT NULL,owner_id uuid NOT NULL,
 provider text NOT NULL,account_email text,account_subject text,access_token_encrypted text,
 refresh_token_encrypted text,token_expires_at timestamptz,root_folder_id text,
 status text NOT NULL DEFAULT 'disconnected',last_error text,last_tested_at timestamptz,
 created_by uuid,updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(owner_type,owner_id,provider));
CREATE TABLE agrodoc_cloud_files(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner_type text,owner_id uuid,
 os_id text,category text,original_name text,mime_type text,size_bytes bigint,uploaded_by uuid,status text);
CREATE TABLE agrodoc_cloud_folders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner_type text,owner_id uuid,
 provider text,folder_key text,provider_folder_id text);
CREATE TABLE agrodoc_cloud_events(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 owner_type text,owner_id uuid,actor_id uuid,action text,details jsonb);
""")
try:
    query(Path('docs/AGROVOO-OAUTH-BIND-PROPOSAL.sql').read_text())
    for indexed in (False,True):
        if indexed:
            reset()
            query(Path('docs/AGROVOO-OAUTH-UNIQUE-PROPOSAL.sql').read_text())
        label='with_index' if indexed else 'without_index'
        reset()
        race(bind(A),bind(B),expected='23505')
        invariant(A)
        results.append(dict(case='exclusive_bind',phase=label,result='PASS',independent_backends=True,advisory_wait=True,loser_sqlstate='23505'))

        g=setup_source()
        before=snapshot()
        race(bind(B,g),bind(B,g),expected='Stale transfer',observer=lambda:assert_snapshot(before))
        invariant(B)
        assert count('SELECT count(*) FROM agrodoc_cloud_events')==2
        assert count("SELECT count(*) FROM agrodoc_cloud_files WHERE owner_id='"+A+"'")==1
        assert count("SELECT count(*) FROM agrodoc_cloud_folders WHERE owner_id='"+A+"'")==1
        assert count("SELECT count(*) FROM agrodoc_cloud_connections WHERE owner_id='"+A+"' AND account_subject IS NULL AND access_token_encrypted IS NULL AND refresh_token_encrypted IS NULL AND status='disconnected'")==1
        results.append(dict(case='same_grant_concurrent_replay',phase=label,result='PASS',independent_backends=True,advisory_wait=True,single_transfer=True))

        g=setup_source()
        before=snapshot()
        race(bind(B,g),bind(B,g),finish='ROLLBACK',observer=lambda:assert_snapshot(before))
        invariant(B)
        assert count('SELECT count(*) FROM agrodoc_cloud_events')==2
        results.append(dict(case='rollback_releases_grant_to_waiter',phase=label,result='PASS',independent_backends=True,advisory_wait=True,no_rolled_back_events=True))

        g=setup_source()
        before=snapshot()
        failed=query(bind(B,g,created_by='qa-invalid-uuid'),check=False)
        assert failed.returncode!=0 and '22P02' in failed.stderr
        assert snapshot()==before
        query(bind(B,g))
        invariant(B)
        results.append(dict(case='write_failure_atomic_rollback',phase=label,result='PASS',sqlstate='22P02',source_history_and_events_unchanged=True,grant_reusable_after_rollback=True))
    print(json.dumps(dict(server_version=query('SHOW server_version').stdout.strip(),cases=results),indent=2))
finally:
    query('DROP FUNCTION IF EXISTS agrodoc_bind_google_identity(jsonb,jsonb); DROP TABLE agrodoc_cloud_events,agrodoc_cloud_files,agrodoc_cloud_folders,agrodoc_cloud_connections;',check=False)
