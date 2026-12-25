import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

export const sizes = {banner:[1600,520], wide:[1600,900], portrait:[1080,1350]};
export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const names = ['id','name','kind','noun','summary','releaseNotes','repository','commit',
  'version','entry','tile','glyph','posters','views','access'];
export function validate(items) {
  assert.ok(Array.isArray(items) && items.length);
  for (const field of ['id','name','repository']) {
    assert.equal(new Set(items.map(x => x[field])).size, items.length, 'Duplicate '+field);
  }
  for (const a of items) {
    const collection = a.members !== undefined;
    assert.deepEqual(Object.keys(a).sort(), [...names,...(collection?['members']:[])].sort(), 'Unexpected or missing fields');
    for (const key of ['name','kind','noun','summary','releaseNotes']) {
      assert.equal(typeof a[key],'string');
      assert.match(a[key],/^[^<>"&\x00-\x1f]{2,180}$/);
      assert.ok(a[key].trim());
    }
    assert.match(a.id,/^da[a-z0-9]+$/);
    assert.match(a.name,/^Da[A-Z][A-Za-z0-9]+$/);
    assert.equal(a.name.toLowerCase(),a.id);
    assert.equal(a.repository,'https://github.com/DaAppliedAI/'+a.id);
    assert.match(a.commit,/^[0-9a-f]{40}$/);
    assert.match(a.version,/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/);
    assert.equal(a.entry,'apps/'+a.id+'/main.tsx');
    assert.equal(a.tile,'packages/editor-kit/src/assets/'+a.id.slice(2)+'.svg');
    assert.deepEqual(Object.keys(a.glyph).sort(),['filled','outline']);
    for(const d of Object.values(a.glyph)) assert.match(d,/^M[0-9., mlhvqcastz-]{15,2048}$/i);
    assert.notEqual(a.glyph.outline,a.glyph.filled);
    assert.deepEqual(Object.keys(a.posters).sort(),Object.keys(sizes).sort());
    for(const role of Object.keys(sizes)) assert.equal(a.posters[role],'lab/media/'+role+'.png');
    assert.deepEqual(a.views,collection?['collection']:['home','editor']);
    assert.deepEqual(a.access,collection?['index','open']:['document','preferences']);
    if(collection) {
      assert.ok(Array.isArray(a.members) && a.members.length && a.members.length===new Set(a.members).size);
      for(const id of a.members) assert.ok(items.some(x=>x.id===id&&!x.members),'Unknown editor '+id);
    }
  }
}
export function checkMedia(role,bytes) {
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a','PNG required');
  assert.equal(bytes.subarray(12,16).toString(),'IHDR');
  assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],sizes[role],role+' dimensions');
  assert.ok(bytes.length<=4*1024*1024 && bytes.includes(Buffer.from('IDAT')) && bytes.subarray(-8,-4).toString()==='IEND');
}

// Select source inputs before fetching. A Desk build needs at least one editor.
export function profile(catalogue,ids) {
  if(ids===undefined)return catalogue;
  const keys=ids.split(',');
  assert.ok(keys.length&&new Set(keys).size===keys.length&&keys.every(id=>catalogue.some(a=>a.id===id)),'Choose distinct known app IDs');
  return catalogue.filter(a=>keys.includes(a.id)).map(a=>{
    if(!a.members)return {...a};
    const members=a.members.filter(id=>keys.includes(id));
    assert.ok(members.length,'Include a compatible editor with Desk');
    return {...a,members};
  });
}
