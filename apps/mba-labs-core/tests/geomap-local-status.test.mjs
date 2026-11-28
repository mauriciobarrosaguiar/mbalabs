import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localStatusSchema} from '../src/app/apps/geomap/local-status.ts';
const snapshot={kind:'geomap-local-status',schemaVersion:1,agentVersion:'0.1.0',hostname:'test-notebook',observedAt:'2026-11-28T22:00:00Z',cpuLogical:4,memory:{TotalVisibleMemorySize:8266836,FreePhysicalMemory:1081232},diskFreeBytes:34719686656,diskTotalBytes:255337689088,localOnly:true,node:{engine:'odx',engineVersion:'3.8.6',version:'2.4.0',totalMemory:4045983744,availableMemory:2112905216,taskQueueCount:0,maxParallelTasks:1}};
test('local snapshot accepts bounded real telemetry format',()=>assert.equal(localStatusSchema.parse(snapshot).node.maxParallelTasks,1));
test('malformed timestamps, remote snapshots and invalid resource counts fail',()=>{
 for(const change of [{observedAt:'yesterday'},{localOnly:false},{diskFreeBytes:-1},{hostname:'x'.repeat(256)},{node:{...snapshot.node,taskQueueCount:1.5}}])assert.equal(localStatusSchema.safeParse({...snapshot,...change}).success,false);
});
