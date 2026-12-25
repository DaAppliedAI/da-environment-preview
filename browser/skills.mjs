// Deliberately small, single-file subset. Treat every instruction as plain text.
export function parseSkill(markdown) {
  if(typeof markdown!=='string'||new TextEncoder().encode(markdown).length>32768||markdown.includes('\0'))
    throw Error('Choose a text file up to 32 KB.');
  const match=/^---\n([\s\S]+?)\n---\n([\s\S]+)$/.exec(markdown.replace(/\r\n/g,'\n').trim());
  if(!match||!match[2].trim())throw Error('Include a name, description and instructions. See the example below.');
  const fields=new Map();
  for(const line of match[1].split('\n')){
    const pair=/^(name|description):\s+(.+)$/.exec(line);
    if(!pair||fields.has(pair[1]))throw Error('Use one name and one plain description, each on a separate line.');
    fields.set(pair[1],pair[2].trim());
  }
  const name=fields.get('name'),description=fields.get('description');
  if(!name||name.length>64||!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name))
    throw Error('Use a short name with lowercase letters, digits and single hyphens.');
  if(!description||description.length>1024||/^[-?:,[\]{}#&*!|>'"%@`]/.test(description)||/: | #/.test(description))
    throw Error('Use one plain sentence for the description.');
  return {name,description,body:match[2].trim()};
}
export function skillText({name,description,body}) {
  return `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}\n`;
}
