import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {spawnSync} from 'node:child_process';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const ignore=new Set(['docs','.git','node_modules','.next','engineering']);
export function assessRepositoryFiles(files) {
  const issues=[];
  for(const [filename,content] of files){
    const base=path.basename(filename);
    if((base==='.env'||base.startsWith('.env.'))&&base!=='.env.example')issues.push('Unauthorized env file: '+filename);
    if(/\.(pem|p12|pfx|key)$/i.test(base))issues.push('Sensitive private-key extension: '+filename);
    if(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(content))issues.push('Private key text: '+filename);
    if(/\b(?:GROQ_API_KEY|MONGODB_URI|AUTH_SECRET|GOOGLE_CLIENT_SECRET|GITHUB_CLIENT_SECRET)\s*[:=]\s*['"][^'"\s]{8,}/.test(content))issues.push('Potential embedded provider credential: '+filename);
  }
  return issues;
}
const scan=(dir)=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(ent=>{
  if(ent.isDirectory())return ignore.has(ent.name)?[]:scan(path.join(dir,ent.name));
  if(ent.isFile()&&(/\.(ts|tsx|js|mjs|json|md|yaml|yml)$/.test(ent.name)||ent.name.startsWith('.env'))){
    const relative=path.relative(root,path.join(dir,ent.name));
    // The root .env is an operator's private, gitignored runtime input, not source code.
    // A nested .env or a Git-tracked .env remains a security failure.
    if(relative==='.env')return [];
    return [[relative,fs.readFileSync(path.join(dir,ent.name),'utf8')]];
  }
  return [];
});
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const findings=assessRepositoryFiles(new Map(scan(root)));
  const gitignore=fs.readFileSync(path.join(root,'.gitignore'),'utf8');
  if(!gitignore.split(/\r?\n/).includes('.env'))findings.push('Root .env must be Git-ignored');
  if(fs.existsSync(path.join(root,'.git'))){
    const tracked=spawnSync('git',['ls-files','--cached','-z'],{cwd:root,encoding:'utf8'});
    if(tracked.status!==0)findings.push('Cannot inspect Git index for tracked credentials');
    else for(const file of tracked.stdout.split('\0')){
      if(file==='.env'||(/(?:^|\/)\.env\./.test(file)&&!file.endsWith('/.env.example')&&file!=='.env.example'))
        findings.push('Git-tracked private environment file: '+file);
    }
  }
  if(findings.length){console.error(findings.join('\n'));process.exitCode=1;}
  else console.log('PASS: scanned source has no embedded credentials; root private .env is Git-ignored and excluded from the source scan.');
}
