import hashlib,json,tempfile,unittest
from pathlib import Path
from unittest.mock import Mock,patch
import automatic_jobs as local
import remote_processing as r
JOB="a"*32;LEASE="12345678-1234-4234-8234-123456789abc"
class TestProcessing(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.path=Path(self.tmp.name)/"lock"
  self.q=Mock();self.client=Mock();self.folder=Path(self.tmp.name)/JOB;self.folder.mkdir()
  self.state={"job":JOB,"project":7,"remoteManifest":"fixture","state":"checking","submissionStarted":False}
  self.claim={"claim":{"job":JOB,"lease":LEASE,"project":7}}
 def poll(self,run):
  with patch.object(local,"get",side_effect=lambda _:self.state.copy()),patch.object(local,"job_dir",return_value=self.folder),patch.object(local,"update"),patch.object(r,"other_unresolved",return_value=False),patch.object(r,"check_originals"),patch.object(r,"idle",return_value=True),patch.object(local,"run",side_effect=run):
   return r.process_once(self.q,7,self.client,lambda:True,lock_path=self.path)
 def test_initial_run(self):
  self.q.call.side_effect=[self.claim,{"ok":True},{"ok":True},{"ok":True},{"ok":True}]
  def run(job,client,lock,resume):
   self.assertFalse(resume);self.state["state"]="completed";lock.release()
  self.assertEqual(self.poll(run),"local_ready");self.assertEqual(self.q.call.call_args.kwargs["state"],"local_ready")
 def test_resume_not_resubmit(self):
  self.state.update(state="interrupted",submissionStarted=True,recoverable=True)
  self.q.call.side_effect=[self.claim,{"ok":True},{"ok":True},{"ok":True},{"ok":True}]
  def run(job,client,lock,resume):
   self.assertTrue(resume);self.state["state"]="partial";lock.release()
  self.assertEqual(self.poll(run),"local_partial")
 def test_lost_ack_preserves_completed(self):
  self.state["state"]="completed"
  self.q.call.side_effect=[self.claim,{"ok":True},{"ok":False}]
  self.assertEqual(self.poll(lambda *a:self.fail("must not run")),"lease_lost")
  self.assertNotIn("processing_finish",[c.args[0] for c in self.q.call.call_args_list])
 def test_completed_recovery_only_reports(self):
  self.state["state"]="completed"
  self.q.call.side_effect=[self.claim,{"ok":True},{"ok":True},{"ok":True}]
  self.assertEqual(self.poll(lambda *a:self.fail("must not run")),"local_ready")
 def test_fingerprint_rejects_modified_photos(self):
  f=self.folder/"fotos";f.mkdir();pairs=[]
  for i in range(5):
   p=f/f"{i+1:03d}.jpg";p.write_bytes(bytes([i])*10);pairs.append((10,local.file_hash(p)))
  self.state.update(photos=5,remoteManifest=hashlib.sha256(json.dumps(pairs,separators=(",",":")).encode()).hexdigest())
  with patch.object(local,"job_dir",return_value=self.folder):
   r.check_originals(JOB,self.state)
   (f/"001.jpg").write_bytes(b"tampered!!")
   with self.assertRaises(RuntimeError):r.check_originals(JOB,self.state)
if __name__=="__main__":unittest.main()
