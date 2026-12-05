import tempfile, unittest, time
from pathlib import Path
from unittest.mock import Mock
import remote_queue as r

JOB="a"*32
LEASE="12345678-1234-4234-8234-123456789abc"
CLAIM={"job":JOB,"lease":LEASE,"project":7,"name":"QA","photos":[]}
class Tests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.path=Path(self.tmp.name)/"lock"
        self.q=Mock()
        self.stage=Mock(return_value={"job":JOB,"state":"checking","submissionStarted":False})
    def run_poll(self,**kw):
        return r.poll_once(self.q,"host",7,stage=self.stage,lock_path=self.path,**kw)
    def test_idle(self):
        self.q.call.return_value={"claim":None}
        self.assertEqual(self.run_poll(),"idle");self.stage.assert_not_called()
    def test_stage(self):
        self.q.call.side_effect=[{"claim":CLAIM},{"ok":True},{"ok":True},{"ok":True}]
        self.assertEqual(self.run_poll(),"staged")
        self.assertEqual([c.args[0] for c in self.q.call.call_args_list],["claim","heartbeat","heartbeat","staged"])
    def test_scope(self):
        self.q.call.return_value={"claim":dict(CLAIM,project=8)}
        with self.assertRaises(ValueError):self.run_poll()
        self.stage.assert_not_called()
    def test_lost_lease(self):
        self.q.call.side_effect=[{"claim":CLAIM},{"ok":True},{"ok":False}]
        with self.assertRaises(RuntimeError):self.run_poll()
        self.assertNotIn("staged",[c.args[0] for c in self.q.call.call_args_list])
    def test_local_already_submitted(self):
        self.q.call.side_effect=[{"claim":CLAIM},{"ok":True}]
        self.stage.return_value={"job":JOB,"state":"processing","submissionStarted":True}
        with self.assertRaises(RuntimeError):self.run_poll()
        self.assertNotIn("staged",[c.args[0] for c in self.q.call.call_args_list])
    def test_concurrent_lock(self):
        with r.exclusive(self.path):
            with self.assertRaises(OSError):self.run_poll()
        self.q.call.assert_not_called()
    def test_endpoint(self):
        for url in ["http://example.com/api/geomap/remote-worker","https://example.com/other","https://user@example.com/api/geomap/remote-worker","https://example.com/api/geomap/remote-worker?x=1"]:
            with self.assertRaises(ValueError):r.Queue(url,"b"*64)
        with self.assertRaises(ValueError):r.Queue("https://example.com/api/geomap/remote-worker","short")
    def test_official_protection_credential_only_in_fixed_endpoint_header(self):
        response=Mock();response.__enter__=Mock(return_value=response);response.__exit__=Mock(return_value=False)
        response.status=200;response.read.return_value=b'{"claim":null}'
        opener=Mock(return_value=response)
        q=r.Queue("https://example.com/api/geomap/remote-worker","b"*64,opener=opener,protection_token="c"*32)
        self.assertEqual(q.call("claim"),{"claim":None})
        request=opener.call_args.args[0]
        self.assertEqual(request.get_header("X-vercel-protection-bypass"),"c"*32)
        self.assertNotIn("c"*32,request.full_url)
        with self.assertRaises(ValueError):r.Queue(q.endpoint,"b"*64,protection_token="bad\r\nheader")
if __name__=="__main__":unittest.main()
