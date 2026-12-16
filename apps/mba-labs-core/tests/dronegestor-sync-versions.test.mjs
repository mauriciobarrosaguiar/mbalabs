import test from "node:test";
import assert from "node:assert/strict";
import { droneSyncDecision } from "../src/lib/dronegestor-sync-guard.ts";
test("equal contents reconcile even when revisions differ",()=>assert.equal(droneSyncDecision("new","new",null),"equal"));
test("only cloud changed: safely receive",()=>assert.equal(droneSyncDecision("base","new","base"),"cloud"));
test("only device changed: safely send",()=>assert.equal(droneSyncDecision("new","base","base"),"local"));
test("both changed: preserve explicit conflict",()=>assert.equal(droneSyncDecision("local","cloud","base"),"conflict"));
test("old installations without base cannot guess",()=>assert.equal(droneSyncDecision("local","cloud",null),"conflict"));
