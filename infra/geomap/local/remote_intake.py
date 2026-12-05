"""Remote intake adapter. No inbound listener and no cloud credentials on disk.
The caller must authenticate the queue and authorize the local project first.
This adapter validates and stages photos only; it never submits a motor task.
"""
import hashlib
import json
import re
import shutil
import struct
import tempfile
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler

import automatic_jobs as local

HEX = re.compile(r"[0-9a-f]{32}")
SHA = re.compile(r"[0-9a-f]{64}")
HOST = re.compile(r"[0-9a-f]{32}\.r2\.cloudflarestorage\.com")

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError("Unexpected storage redirect")

def open_photo(url):
    return build_opener(NoRedirect()).open(Request(url, method="GET"), timeout=60)

def validate(manifest, host):
    if not isinstance(host, str) or not HOST.fullmatch(host):
        raise ValueError("Invalid configured R2 host")
    if not isinstance(manifest, dict) or not isinstance(manifest.get("job"), str) or not HEX.fullmatch(manifest["job"]):
        raise ValueError("Invalid remote job")
    photos = manifest.get("photos")
    if not isinstance(photos, list) or not 5 <= len(photos) <= 90:
        raise ValueError("Expected 5 to 90 photos")
    sizes, hashes = [], []
    for index, photo in enumerate(photos):
        if not isinstance(photo, dict):
            raise ValueError("Invalid photo")
        size, digest, url = photo.get("size"), photo.get("sha256"), photo.get("url")
        if type(size) is not int or not 4 <= size <= 64*1024**2:
            raise ValueError("Invalid photo size")
        if not isinstance(digest, str) or not SHA.fullmatch(digest) or digest in hashes:
            raise ValueError("Invalid or duplicate digest")
        if not isinstance(url, str):
            raise ValueError("Invalid URL")
        u = urlsplit(url)
        # Generated object keys only. Never allow credentials, alternative hosts,
        # redirects, arbitrary object paths, or unrelated storage prefixes.
        key = "/mba-geomap/remote/" + manifest["job"] + "/photos/" + f"{index+1:03d}.jpg"
        if u.scheme != "https" or u.netloc != host or u.path != key or not u.query or u.fragment:
            raise ValueError("Unexpected storage URL")
        sizes.append(size)
        hashes.append(digest)
    if sum(sizes) > local.MAX_BYTES:
        raise ValueError("Upload exceeds limit")
    fingerprint = hashlib.sha256(json.dumps(list(zip(sizes, hashes)), separators=(",", ":")).encode()).hexdigest()
    return sizes, hashes, fingerprint

def stage(manifest, host, project, name="Remote survey", *, opener=open_photo):
    if type(project) is not int or project < 1:
        raise ValueError("Invalid authorized project")
    sizes, hashes, fingerprint = validate(manifest, host)
    job = manifest["job"]
    folder = local.job_dir(job)
    if folder.exists():
        state = local.get(job)
        if state.get("remoteManifest") != fingerprint or state.get("project") != project:
            raise RuntimeError("Existing job requires reconciliation")
        return state
    # The spool and local originals coexist until intake finishes.
    if shutil.disk_usage(Path.home()).free < 8*1024**3 + 2*sum(sizes):
        raise RuntimeError("Insufficient disk space")
    header = json.dumps(sizes).encode()
    with tempfile.TemporaryFile(mode="w+b") as spool:
        spool.write(struct.pack(">I", len(header)))
        spool.write(header)
        for photo, size, digest in zip(manifest["photos"], sizes, hashes):
            sha = hashlib.sha256()
            remaining = size
            with opener(photo["url"]) as response:
                while remaining:
                    block = response.read(min(65536, remaining))
                    if not block:
                        raise ValueError("Incomplete remote photo")
                    sha.update(block)
                    spool.write(block)
                    remaining -= len(block)
                if response.read(1) or sha.hexdigest() != digest:
                    raise ValueError("Remote photo integrity mismatch")
        length = spool.tell()
        spool.seek(0)
        local.receive(spool, length, project, name, job_id=job)
    # If the process crashes before this marker, the next attempt fails closed.
    return local.update(folder, "checking", remoteManifest=fingerprint)
