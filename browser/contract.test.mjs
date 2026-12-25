import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {checkMedia,validate} from './contract.mjs';
const catalogue=()=>JSON.parse(readFileSync(new URL('./catalogue.json',import.meta.url)));
test('the collection points to the same three editors',()=>validate(catalogue()));
for(const [reason,mutation] of Object.entries({
  'duplicate name':c=>{c[1].name=c[0].name},
  'path outside the repository':c=>{c[0].tile='../icon.svg'},
  'unknown host':c=>{c[1].repository='file:///tmp'},
  'unversioned entry':c=>{c[1].commit='main'},
  'missing portrait':c=>{delete c[0].posters.portrait},
  'ambiguous glyph':c=>{c[2].glyph.filled=c[2].glyph.outline},
  'string injection':c=>{c[0].summary='<div>untrusted</div>'},
  'extra permissions':c=>{c[0].access.push('accounts')},
  'collection owns another editor':c=>{c[3].views.push('editor')},
  'circular reference':c=>{c[3].members.push('dadesk')},
  'duplicate member':c=>{c[3].members.push('daslides')},
  'unknown fields':c=>{c[3].secret='test'}
})) test('reject '+reason,()=>{const c=catalogue();mutation(c);assert.throws(()=>validate(c));});
test('reject renamed or incomplete artwork',()=>{
  assert.throws(()=>checkMedia('banner',Buffer.from('invalid')));
  const bytes=Buffer.from('89504e470d0a1a0a0000000d494844520000064000000384','hex');
  assert.throws(()=>checkMedia('banner',bytes));
  assert.throws(()=>checkMedia('wide',bytes));
});
test('every CSS variable used by the browser has a value',()=>{
  const css=['tokens','app','library'].map(name=>readFileSync(new URL('./'+name+'.css',import.meta.url),'utf8')).join('\n');
  const declared=new Set(Array.from(css.matchAll(/(--[\w-]+)\s*:/g),m=>m[1]));
  for(const [,token] of css.matchAll(/var\((--[\w-]+)/g)) assert.ok(declared.has(token),token);
});
