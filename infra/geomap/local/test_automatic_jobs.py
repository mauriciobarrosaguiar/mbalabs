import io,json,struct,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
import automatic_jobs as a
def body(files):
    header=json.dumps([len(f) for f in files]).encode()
    return struct.pack(">I",len(header))+header+b"".join(files)
class AutoTests(unittest.TestCase):
    def test_receive_and_duplicate(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(a,"root",return_value=Path(tmp)),patch.object(a.shutil,"disk_usage",return_value=type("Disk",(),{"free":20*1024**3})()):
            files=[b"\xff\xd8\xff"+bytes([i])*10 for i in range(5)]
            raw=body(files);job=a.receive(io.BytesIO(raw),len(raw),1)
            self.assertEqual(a.get(job)["state"],"checking")
            self.assertEqual(len(a.list_jobs({2})),0)
            self.assertEqual(len(a.list_jobs({1})),1)
            self.assertEqual((a.job_dir(job)/"fotos"/"001.jpg").read_bytes(),files[0])
            duplicate=body([files[0]]*5)
            with self.assertRaises(ValueError):a.receive(io.BytesIO(duplicate),len(duplicate),1)
            with self.assertRaises(FileNotFoundError):a.product(job,"estado.json")
            a.interrupt_previous();self.assertEqual(a.get(job)["state"],"interrupted")
    def test_profile_complete(self):
        p={x["name"]:x["value"] for x in a.PROFILE}
        self.assertFalse(p["fast-orthophoto"]);self.assertTrue(p["dtm"]);self.assertTrue(p["dsm"]);self.assertEqual(p["max-concurrency"],1)
if __name__=="__main__":unittest.main()
