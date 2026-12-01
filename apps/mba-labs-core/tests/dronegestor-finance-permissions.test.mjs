import test, {beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {state} from './helpers/dronegestor-company-fixture.mjs';

const fixture = new URL('./helpers/dronegestor-company-fixture.mjs', import.meta.url).href;
const hook = registerHooks({resolve(s, c, next) {
  if (['@/lib/core-data', '@mba-labs/shared/supabase/server'].includes(s)) return {url:fixture, shortCircuit:true};
  if (s.startsWith('@/lib/')) return {url:new URL('../src/lib/' + s.slice(6) + '.ts', import.meta.url).href, shortCircuit:true};
  if (s === './dronegestor-role') return {url:new URL('../src/lib/dronegestor-role.ts', import.meta.url).href, shortCircuit:true};
  if (s === 'next/server') return next('next/server.js', c);
  return next(s, c);
}});
const {GET, POST, PATCH} = await import('../src/app/api/dronegestor/financeiro/route.ts');
hook.deregister();
const session = perfil => ({user:{id:'auth'}, profile:{id:'user',tipo:'usuario',status:'ativo',empresa_id:'company'}, appsLiberados:[{slug:'dronegestor',canAccess:true}], permissoes:[{appSlug:'dronegestor',perfil,podeAcessar:true}]});
beforeEach(() => {state.factories = 0;});

test('gestor e RT com perfil de aplicativo não leem nem alteram financeiro', async () => {
  for (const perfil of ['gestor_operacional','responsavel_tecnico']) {
    state.session = session(perfil);
    for (const [method, handler] of [['GET',GET],['POST',POST],['PATCH',PATCH]]) {
      const request = new Request('http://localhost/api/dronegestor/financeiro', {method, ...(method === 'GET' ? {} : {body:'{}',headers:{'content-type':'application/json'}})});
      const response = await handler(request);
      assert.equal(response.status, 403);
      assert.match((await response.json()).error, /restrito/);
    }
  }
  assert.equal(state.factories, 0);
});

test('financeiro rejeita sessão ausente e RT inativo antes de acessar banco', async () => {
  state.session = null;
  assert.equal((await GET()).status, 401);
  state.session = session('responsavel_tecnico');
  state.session.profile.status = 'bloqueado';
  assert.equal((await GET()).status, 401);
  assert.equal(state.factories, 0);
});

test('administrador global não contorna allowlist financeira do Preview', async () => {
  const previous = {...process.env};
  try {
    process.env.VERCEL_ENV = 'preview';
    process.env.AGROVOO_FINANCE_ENABLED = 'true';
    process.env.AGROVOO_FINANCE_HOMOLOGATION_COMPANY_IDS = 'other-company';
    state.session = session('admin_empresa');
    state.session.profile.tipo = 'super_admin';
    const response = await GET();
    assert.equal(response.status, 503);
    assert.equal((await response.json()).disabled, true);
    assert.equal(state.factories, 0);
  } finally {
    for (const key of ['VERCEL_ENV','AGROVOO_FINANCE_ENABLED','AGROVOO_FINANCE_HOMOLOGATION_COMPANY_IDS']) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
  }
});
