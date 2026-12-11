import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCertificateQr } from "../src/app/mba-treinamentos/validar/qr-code.ts";
const code = "MBA-0123456789ABCDEF0123456789ABCDEF";
test("normaliza código impresso", () => assert.equal(parseCertificateQr(code.toLowerCase()), code));
test("extrai código de URL e nunca devolve um destino externo", () => assert.equal(parseCertificateQr("https://example.org/mba-treinamentos/validar?codigo="+code), code));
test("rejeita conteúdo estranho", () => { for (const input of ["INVALIDO","javascript:alert(1)","https://example.org/outro?codigo="+code,"https://example.org/mba-treinamentos/validar?codigo="+code+"&codigo="+code]) assert.equal(parseCertificateQr(input),null); });
