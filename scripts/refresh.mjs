import {mkdtemp, readFile, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {resolve, dirname, join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createCandidate, integrationInputs, fileHash, requireNode} from '../source/runtime-integration/scripts/candidate.mjs'

requireNode()
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourceRoot = join(root, 'source')
const pkg = join(sourceRoot, 'runtime-integration')
const pins = join(pkg, 'reviewed-upstream.json')
if (await fileHash(pins) !== '8fc7fc69ece715b372273acb34f806df8cc61dec4794ebf785eb4dbd03f8b56f') {
  throw Error('The approved host list changed. Review the contract first.')
}
const {files} = JSON.parse(await readFile(pins, 'utf8'))
for (const [name, hash] of Object.entries(files)) {
  if (await fileHash(join(sourceRoot, name)) !== hash) throw Error('Host input changed: ' + name)
}
const integration = await integrationInputs(pkg)
for (const [key, hash] of Object.entries(integration.files)) {
  if (key.split('/').some(part => part.startsWith('.')) || !/\.(?:json|md|ts|mjs)$/.test(key)) {
    throw Error('Unexpected source input: ' + key)
  }
  files['runtime-integration/' + key] = hash
}
const revision = 'da-environment-runtime-' + integration.sha256.slice(0, 16)
const manifest = {revision, files: Object.fromEntries(Object.keys(files).sort().map(k => [k, files[k]]))}
await writeFile(join(sourceRoot, 'INPUTS.json'), JSON.stringify(manifest, null, 2) + '\n')
const out = join(await mkdtemp(join(tmpdir(), 'da-candidate-')), 'candidate.json')
const {candidateSha256} = await createCandidate({sourceRoot, revision, coverage:'combined-source', out})
await writeFile(join(root, 'candidate.json'), await readFile(out))
await writeFile(join(root, 'candidate.sha256'), candidateSha256 + '  candidate.json\n')
console.log(revision, candidateSha256)
