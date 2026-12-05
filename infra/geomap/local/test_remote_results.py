import hashlib,tempfile,unittest
from pathlib import Path
from unittest.mock import Mock,patch
import remote_results as r
import automatic_jobs as local
HOST="a"*32+".r2.cloudflarestorage.com"; JOB="b"*32; LEASE="12345678-1234-4234-8234-123456789abc"
class TestResults(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
  self.file=Path(self.tmp.name)/"Resultados-GeoMap.zip";self.file.write_bytes(b"test zip fixture")
  self.sha=hashlib.sha256(self.file.read_bytes()).hexdigest();self.size=self.file.stat().st_size
  self.url=f"https://{HOST}/mba-geomap/remote/{JOB}/results/{self.sha}.zip?signature=test"
  self.state={"state":"completed","products":[{"path":"entrega-123/Resultados-GeoMap.zip","bytes":self.size,"sha256":self.sha}]}
  self.q=Mock();self.q.call.side_effect=[{"ok":True,"put":self.url,"get":self.url},{"ok":True,"put":self.url,"get":self.url},{"ok":True}]
 def test_verified_publish(self):
  tx=Mock()
  with patch.object(local,"product",return_value=self.file):
   self.assertEqual(r.publish(self.q,HOST,JOB,LEASE,self.state,transport=tx),"available")
  self.assertEqual([x.args[1] for x in tx.call_args_list],["PUT","GET"])
  self.assertEqual([x.args[0] for x in self.q.call.call_args_list],["result_reserve","result_reserve","result_publish"])
 def test_failed_readback_never_publish(self):
  def transport(url,method,*args):
   if method=="GET":raise RuntimeError("checksum mismatch")
  with patch.object(local,"product",return_value=self.file):
   with self.assertRaises(RuntimeError):r.publish(self.q,HOST,JOB,LEASE,self.state,transport=transport)
  self.assertNotIn("result_publish",[x.args[0] for x in self.q.call.call_args_list])
 def test_reject_bad_url_and_modified_file(self):
  with self.assertRaises(ValueError):r.validate_url("https://evil.example/x?x=1",HOST,JOB,self.sha)
  self.file.write_bytes(b"altered")
  with patch.object(local,"product",return_value=self.file):
   with self.assertRaises(ValueError):r.publish(self.q,HOST,JOB,LEASE,self.state,transport=Mock())
  self.q.call.assert_not_called()
if __name__=="__main__":unittest.main()
