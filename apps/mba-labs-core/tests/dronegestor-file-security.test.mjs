import test from 'node:test';
import assert from 'node:assert/strict';
import {agroVooPdfHeaders} from '../src/lib/agrovoo-file-security.ts';
test('PDF preview permits only same-origin framing and retains restrictive content policy',()=>{
 const headers=agroVooPdfHeaders('application/pdf');
 assert.equal(headers['X-Frame-Options'],'SAMEORIGIN');
 assert.match(headers['Content-Security-Policy'],/frame-ancestors 'self'/);
 assert.match(headers['Content-Security-Policy'],/default-src 'none'/);
 assert.doesNotMatch(headers['Content-Security-Policy'],/sandbox|unsafe-inline|unsafe-eval/);
});
test('non-PDF documents do not override the global frame protection',()=>{
 for(const mime of ['text/html','application/octet-stream','image/png','application/vnd.google-earth.kml+xml'])assert.deepEqual(agroVooPdfHeaders(mime),{});
});
