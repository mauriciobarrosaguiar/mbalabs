import hashlib, io, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
import automatic_jobs as local
import remote_intake as remote

HOST = "a"*32 + ".r2.cloudflarestorage.com"
JOB = "b"*32
FILES = [b"\xff\xd8\xff" + bytes([i])*10 for i in range(5)]
def manifest():
    return {"job": JOB, "photos": [
        {"size": len(f), "sha256": hashlib.sha256(f).hexdigest(),
         "url": f"https://{HOST}/mba-geomap/remote/{JOB}/photos/{i+1:03d}.jpg?signature=test"}
        for i,f in enumerate(FILES)]}
def fetch(url):
    return io.BytesIO(FILES[int(url.split("/")[-1][:3])-1])
class RemoteIntakeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.p = patch.object(local, "root", return_value=Path(self.tmp.name))
        self.p.start()
        self.addCleanup(self.p.stop)
        self.disk = patch.object(local.shutil,"disk_usage",return_value=type("Disk",(),{"free":20*1024**3})())
        self.disk.start()
        self.addCleanup(self.disk.stop)
    def test_staging_and_retry(self):
        state = remote.stage(manifest(), HOST, 1, opener=fetch)
        self.assertEqual(state["job"], JOB)
        self.assertEqual(state["state"], "checking")
        self.assertFalse(state["submissionStarted"])
        self.assertEqual((local.job_dir(JOB)/"fotos"/"001.jpg").read_bytes(), FILES[0])
        with patch.object(remote,"open_photo",side_effect=AssertionError()):
            self.assertEqual(remote.stage(manifest(), HOST, 1, opener=lambda _: self.fail("must not redownload")), state)
        with self.assertRaises(RuntimeError):
            remote.stage(manifest(), HOST, 2, opener=fetch)
    def test_ninety_photo_boundary(self):
        m=manifest()
        m["photos"]=[{"size":13,"sha256":format(i,"064x"),"url":f"https://{HOST}/mba-geomap/remote/{JOB}/photos/{i+1:03d}.jpg?signature=test"} for i in range(90)]
        self.assertEqual(len(remote.validate(m,HOST)[0]),90)
        m["photos"].append(m["photos"][0])
        with self.assertRaises(ValueError):remote.validate(m,HOST)
    def test_bad_content(self):
        for content in [FILES[0][:-1], FILES[0]+b"x", b"x"*len(FILES[0])]:
            with self.assertRaises(ValueError):
                remote.stage(manifest(), HOST, 1, opener=lambda _: io.BytesIO(content))
            self.assertFalse(local.job_dir(JOB).exists())
    def test_invalid_urls_and_duplicates(self):
        for url in ["http://"+HOST, "https://127.0.0.1/x", "https://"+HOST+"/other?x=1"]:
            m=manifest();m["photos"][0]["url"]=url
            with self.assertRaises(ValueError):remote.validate(m,HOST)
        m=manifest();m["photos"][1]["sha256"]=m["photos"][0]["sha256"]
        with self.assertRaises(ValueError):remote.validate(m,HOST)
    def test_existing_unmarked_job_fails_closed(self):
        folder=local.job_dir(JOB);folder.mkdir()
        local.update(folder,"checking",job=JOB,project=1)
        with self.assertRaises(RuntimeError):
            remote.stage(manifest(),HOST,1,opener=fetch)
if __name__ == "__main__":
    unittest.main()
