import io,json,struct,tempfile,unittest,threading,uuid,zipfile
from pathlib import Path
from unittest.mock import patch,Mock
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
    def test_webodm_wire_values_preserve_false_without_falsy_options(self):
        options=a.wire_options()
        # This is the validation performed by the installed WebODM 4.1.
        self.assertTrue(all(p['name'] and p['value'] for p in options))
        values={p['name']:p['value'] for p in options}
        self.assertEqual(values['fast-orthophoto'],'false')
        self.assertEqual(values['skip-3dmodel'],'false')
        self.assertEqual(values['skip-report'],'false')
        self.assertEqual(values['dtm'],'true')
    def test_recover_existing_never_submits_and_preserves_attempts(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(a,"root",return_value=Path(tmp)),patch.object(a.shutil,"disk_usage",return_value=type("Disk",(),{"free":20*1024**3})()):
            job="a"*32;task=str(uuid.uuid4());folder=a.job_dir(job);folder.mkdir()
            a.update(folder,"interrupted",job=job,project=1,photos=7,recoverable=True,submissionStarted=True)
            old=folder/"entrega-original";old.mkdir();(old/"keep.txt").write_text("preserve")
            client=Mock()
            def request(path,method="GET",parts=None):
                self.assertEqual(method,"GET")
                if path.endswith("/tasks/"):return [{"id":task,"name":"MBA GeoMap "+job}]
                return {"id":task,"name":"MBA GeoMap "+job,"status":40,"running_progress":1}
            client.request.side_effect=request
            def collect(project,tid,attempt):
                self.assertEqual(tid,task);src=attempt/"motor";src.mkdir();(src/"Ortomosaico.tif").write_bytes(b"fixture");return src
            def qgis(args,log,timeout):
                out=Path(args[args.index("--output")+1]);out.mkdir();(out/"manifesto.json").write_text(json.dumps({"state":"completed","issues":[]}));(out/"Relatorio-geral-PT-BR.pdf").write_bytes(b"fixture PDF")
            lock=threading.Lock();lock.acquire()
            with patch.object(a,"collect",side_effect=collect),patch.object(a,"qgis",side_effect=qgis):
                a.run(job,client,lock,True)
            data=a.get(job);self.assertEqual(data["state"],"completed");self.assertFalse(lock.locked());self.assertEqual(data["task"],task);self.assertEqual((old/"keep.txt").read_text(),"preserve")
            self.assertEqual(len(data["products"]),4)
            path=next(p["path"] for p in data["products"] if p["path"].endswith(".zip"))
            with zipfile.ZipFile(a.product(job,path)) as z:self.assertIsNone(z.testzip());self.assertIn("produtos/Relatorio-geral-PT-BR.pdf",z.namelist())
            with self.assertRaises(FileNotFoundError):a.product(job,"entrega-original/keep.txt")
            bundle=a.product(job,path)
            with bundle.open("ab") as stream:stream.write(b"tampered")
            with self.assertRaises(FileNotFoundError):a.product(job,path)
    def test_ambiguous_submission_never_repeats(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(a,"root",return_value=Path(tmp)):
            job="b"*32;folder=a.job_dir(job);folder.mkdir();a.update(folder,"interrupted",job=job,project=1,photos=7,recoverable=True,submissionStarted=True)
            client=Mock();client.request.return_value=[]
            lock=threading.Lock();lock.acquire()
            a.run(job,client,lock,True)
            self.assertEqual(a.get(job)["state"],"interrupted");self.assertTrue(a.get(job)["recoverable"]);self.assertFalse(lock.locked())
            client.request.assert_called_once_with("/api/projects/1/tasks/")
    def test_resume_existing_uuid_must_match_name(self):
        client=Mock();tid=str(uuid.uuid4());client.request.return_value={"id":tid,"name":"outra tarefa"}
        with self.assertRaises(RuntimeError):a.resolve_task({"project":1,"task":tid,"job":"c"*32},client)
    def test_session_expiry_during_ambiguous_task_lookup_remains_recoverable(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(a,"root",return_value=Path(tmp)):
            job="f"*32;folder=a.job_dir(job);folder.mkdir()
            a.update(folder,"interrupted",job=job,project=1,photos=7,recoverable=True,submissionStarted=True)
            client=Mock();client.request.side_effect=a.WebODMError(401)
            lock=threading.Lock();lock.acquire();a.run(job,client,lock,True)
            self.assertEqual(a.get(job)["state"],"interrupted")
            self.assertTrue(a.get(job)["recoverable"])
            client.request.assert_called_once_with("/api/projects/1/tasks/")
    def test_initial_submission_once_and_interruption(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(a,"root",return_value=Path(tmp)):
            job="d"*32;folder=a.job_dir(job);folder.mkdir();(folder/"fotos").mkdir()
            a.update(folder,"checking",job=job,project=1,photos=7,recoverable=False)
            client=Mock()
            def request(path,method="GET",parts=None):
                if path.endswith("options/"):return a.PROFILE
                if method=="POST":raise RuntimeError("connection lost after submit")
                raise AssertionError(path)
            client.request.side_effect=request
            lock=threading.Lock();lock.acquire()
            with patch.object(a,"qgis"):a.run(job,client,lock)
            data=a.get(job);self.assertTrue(data["submissionStarted"]);self.assertTrue(data["recoverable"]);self.assertEqual(data["state"],"interrupted");self.assertFalse(lock.locked())
            self.assertEqual(sum(c.args[1]=="POST" for c in client.request.call_args_list if len(c.args)>1),1)
    def test_definitive_engine_validation_rejection_is_not_recoverable(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(a,"root",return_value=Path(tmp)):
            job="e"*32;folder=a.job_dir(job);folder.mkdir();(folder/"fotos").mkdir()
            a.update(folder,"checking",job=job,project=1,photos=7,recoverable=False)
            client=Mock()
            def request(path,method="GET",parts=None):
                if path.endswith("options/"):return a.PROFILE
                raise a.WebODMError(400)
            client.request.side_effect=request
            lock=threading.Lock();lock.acquire()
            with patch.object(a,"qgis"):a.run(job,client,lock)
            self.assertEqual(a.get(job)["state"],"failed")
            self.assertFalse(a.get(job)["recoverable"])
            self.assertFalse(a.has_unresolved({1}))
if __name__=="__main__":unittest.main()
