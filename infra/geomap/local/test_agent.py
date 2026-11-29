import http.client
import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch
import agent

class Upstream(BaseHTTPRequestHandler):
    calls=[]
    active=False
    def log_message(self,*args): pass
    def do_GET(self):
        if self.headers.get('Cookie')!='sessionid=test':
            self.send_response(403); self.end_headers(); return
        if self.path=='/api/projects/': body=[{'id':1}]
        elif self.path=='/api/projects/1/tasks/': body=[{'status':20 if self.active else 40}]
        else: body={'ok':True}
        raw=json.dumps(body).encode(); self.send_response(200); self.send_header('Content-Length',str(len(raw))); self.end_headers(); self.wfile.write(raw)
    def do_POST(self):
        raw=self.rfile.read(int(self.headers.get('Content-Length',0)))
        self.calls.append((raw,self.headers.get('Origin'),self.headers.get('Cookie')))
        self.send_response(201); self.send_header('Content-Length','2'); self.end_headers(); self.wfile.write(b'{}')

class Integration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.up=ThreadingHTTPServer(('127.0.0.1',0),Upstream)
        cls.local=ThreadingHTTPServer(('127.0.0.1',0),agent.Handler)
        agent.UPSTREAM_PORT=cls.up.server_port; agent.PORT=cls.local.server_port; agent.ORIGIN=f'http://127.0.0.1:{agent.PORT}'
        for server in (cls.up,cls.local): threading.Thread(target=server.serve_forever,daemon=True).start()
    @classmethod
    def tearDownClass(cls):
        for server in (cls.local,cls.up): server.shutdown(); server.server_close()
    def request(self,path,method='GET',body=None,**headers):
        conn=http.client.HTTPConnection('127.0.0.1',agent.PORT,timeout=5)
        conn.request(method,path,body,headers); res=conn.getresponse(); data=res.read(); code=res.status; conn.close(); return code,data
    def test_unauthenticated_status_rejected(self): self.assertEqual(self.request('/geomap-local/status')[0],401)
    def test_foreign_origin_and_dns_rebinding(self):
        self.assertEqual(self.request('/geomap-local/status',Origin='https://evil.example')[0],403)
        self.assertEqual(self.request('/geomap-local/status',Host='evil.example')[0],403)
        self.assertEqual(self.request('/geomap-local/status',**{'Sec-Fetch-Site':'same-site'})[0],403)
    def test_status_authenticated(self):
        with patch.object(agent,'snapshot',return_value={'localOnly':True}):
            code,data=self.request('/geomap-local/status',Cookie='sessionid=test')
            self.assertEqual(code,200); self.assertTrue(json.loads(data)['localOnly'])
    def test_streaming_and_origin_translation(self):
        body=b'private-local-photo'*20000
        code,_=self.request('/api/projects/',method='POST',body=body,Origin=agent.ORIGIN,Cookie='sessionid=test')
        self.assertEqual(code,201); self.assertEqual(Upstream.calls[-1],(body,agent.UPSTREAM,'sessionid=test'))
    def test_one_task_and_concurrent_upload_gate(self):
        Upstream.active=True
        try: self.assertEqual(self.request('/api/projects/1/tasks/','POST',b'x',Origin=agent.ORIGIN,Cookie='sessionid=test')[0],409)
        finally: Upstream.active=False
        agent.ADMISSION.acquire()
        try: self.assertEqual(self.request('/api/projects/1/tasks/','POST',b'x',Origin=agent.ORIGIN,Cookie='sessionid=test')[0],409)
        finally: agent.ADMISSION.release()
    def test_upload_size_and_forbidden_mutations(self):
        self.assertEqual(self.request('/api/projects/','POST',b'',Origin=agent.ORIGIN,**{'Content-Length':str(agent.MAX_UPLOAD+1)})[0],413)
        self.assertEqual(self.request('/api/projects/1/','DELETE',b'',Origin=agent.ORIGIN)[0],405)
        self.assertEqual(self.request('/api/admin/users/','POST',b'',Origin=agent.ORIGIN)[0],403)
        self.assertEqual(self.request('/api/projects/','POST',b'')[0],403)
    def test_local_assets_and_no_cors(self):
        code,data=self.request('/geomap-local/'); self.assertEqual(code,200); self.assertIn(b'MBA GeoMap Local',data)
        self.assertEqual(self.request('/geomap-local/../../agent.py')[0],404)
    def test_hosted_link_can_only_open_public_landing(self):
        headers={'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'}
        self.assertEqual(self.request('/geomap-local/',**headers)[0],200)
        self.assertEqual(self.request('/geomap-local/status',**headers)[0],403)

    def test_terrain_requires_auth_origin_and_confirmation(self):
        path='/geomap-local/terrain'
        headers={'Origin':agent.ORIGIN,'Content-Type':'application/octet-stream','X-GeoMap-Vertical-Unit':'m'}
        self.assertEqual(self.request(path,'POST',b'12345678',**headers)[0],401)
        self.assertEqual(self.request(path,'POST',b'12345678',Cookie='sessionid=test',Origin='https://evil.example')[0],403)
        self.assertEqual(self.request(path,'POST',b'12345678',Cookie='sessionid=test',Origin=agent.ORIGIN)[0],400)
        self.assertEqual(self.request(path,'POST',b'x',Cookie='sessionid=test',**headers)[0],413)
        with patch.object(agent,'snapshot',return_value={'node':{'taskQueueCount':0}}),patch.object(agent.terrain_jobs,'run_job',return_value={'state':'completed','job':'a'*32}):
            self.assertEqual(self.request(path,'POST',b'12345678',Cookie='sessionid=test',**headers)[0],201)
            Upstream.active=True
            try: self.assertEqual(self.request(path,'POST',b'12345678',Cookie='sessionid=test',**headers)[0],409)
            finally: Upstream.active=False
        self.assertEqual(self.request('/geomap-local/terrain/'+'a'*32+'/agent.py',Cookie='sessionid=test')[0],404)

    def test_prepare_routes(self):
        headers={'Origin':agent.ORIGIN,'Content-Type':'application/octet-stream','Cookie':'sessionid=test'}
        path='/geomap-local/prepare/'
        self.assertEqual(self.request(path+'mdt','POST',b'12345678',**headers)[0],400)
        self.assertEqual(self.request(path+'cloud','POST',b'12345678',Origin='https://evil.example')[0],403)
        self.assertEqual(self.request(path+'rgb','POST',b'12345678',Origin=agent.ORIGIN,**{'Content-Type':'application/octet-stream'})[0],401)
        with patch.object(agent,'snapshot',return_value={'node':{'taskQueueCount':0}}),patch.object(agent.terrain_jobs,'prepare_job',return_value={'state':'completed','mode':'cloud'}) as runner:
            self.assertEqual(self.request(path+'cloud','POST',b'LASF1234',**headers)[0],201)
            self.assertEqual(runner.call_args.args[2],'cloud')
            self.assertEqual(self.request(path+'unknown','POST',b'LASF1234',**headers)[0],405)
            Upstream.active=True
            try: self.assertEqual(self.request(path+'rgb','POST',b'12345678',**headers)[0],409)
            finally: Upstream.active=False
        self.assertEqual(self.request(path+'a'*32+'/agent.py',Cookie='sessionid=test')[0],404)

    def test_automatic_requires_auth_and_project(self):
        self.assertEqual(self.request('/geomap-local/auto')[0],401)
        self.assertEqual(self.request('/geomap-local/auto',Cookie='sessionid=test',Origin='https://evil.example')[0],403)
        with patch.object(agent.automatic_jobs,'list_jobs',return_value=[]) as get:
            self.assertEqual(self.request('/geomap-local/auto',Cookie='sessionid=test')[0],200)
            self.assertEqual(get.call_args.args[0],{1})
        headers={'Origin':agent.ORIGIN,'Content-Type':'application/octet-stream','Cookie':'sessionid=test'}
        self.assertEqual(self.request('/geomap-local/auto/99','POST',b'12345678',**headers)[0],404)
        self.assertEqual(self.request('/geomap-local/auto/1','POST',b'x',**headers)[0],413)
        agent.ADMISSION.acquire()
        try:self.assertEqual(self.request('/geomap-local/auto/1','POST',b'12345678',**headers)[0],409)
        finally:agent.ADMISSION.release()

    def test_resume_route_rejects_unknown_unauthorized_and_active(self):
        path='/geomap-local/auto/'+'a'*32+'/resume'
        headers={'Origin':agent.ORIGIN,'Cookie':'sessionid=test'}
        self.assertEqual(self.request(path,'POST',b'',Origin=agent.ORIGIN)[0],401)
        with patch.object(agent.automatic_jobs,'get',return_value={'project':2,'state':'interrupted','recoverable':True}):
            self.assertEqual(self.request(path,'POST',b'',**headers)[0],404)
        with patch.object(agent.automatic_jobs,'get',return_value={'project':1,'state':'completed','recoverable':False}):
            self.assertEqual(self.request(path,'POST',b'',**headers)[0],409)
        with patch.object(agent.automatic_jobs,'get',return_value={'project':1,'state':'interrupted','recoverable':True}):
            self.assertEqual(self.request(path,'POST',b'x',**headers)[0],400)
            agent.ADMISSION.acquire()
            try:self.assertEqual(self.request(path,'POST',b'',**headers)[0],409)
            finally:agent.ADMISSION.release()
            with patch.object(agent.threading,'Thread') as thread:
                self.assertEqual(self.request(path,'POST',b'',**headers)[0],202)
                self.assertTrue(thread.call_args.kwargs['args'][-1])
                thread.return_value.start.assert_called_once()
                agent.ADMISSION.release()

if __name__=='__main__': unittest.main(verbosity=2)
