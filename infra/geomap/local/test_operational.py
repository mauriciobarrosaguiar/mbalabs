import json
import tempfile
import unittest
import uuid
from pathlib import Path
from operational import device_identity,operational_snapshot

class Operational(unittest.TestCase):
    def test_identity_is_stable_and_not_silently_replaced(self):
        with tempfile.TemporaryDirectory() as directory:
            value=device_identity(directory);self.assertEqual(value,device_identity(directory));uuid.UUID(value)
            Path(directory,'device-id').write_text('damaged')
            with self.assertRaises(ValueError):device_identity(directory)
    def test_only_operational_allowlist_is_exported(self):
        value={'deviceId':str(uuid.uuid4()),'observedAt':'2026-11-28T23:00:00Z','agentVersion':'0.2.0','cpuPercent':35,'memory':{'FreePhysicalMemory':100},'diskFreeBytes':200,'node':{'engine':'odx','engineVersion':'3.8.6','taskQueueCount':0,'maxParallelTasks':1,'gps':'PRIVATE_GPS'},'hostname':'PRIVATE_HOST','password':'PRIVATE_PASSWORD','project':'PRIVATE_PROJECT','coordinates':'PRIVATE_COORDINATES'}
        result=operational_snapshot(value);self.assertNotIn('PRIVATE',json.dumps(result));self.assertNotIn('online',result);self.assertEqual(result['memoryAvailableBytes'],102400)

if __name__=='__main__':unittest.main()
