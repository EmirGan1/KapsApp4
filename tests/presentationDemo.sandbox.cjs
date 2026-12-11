// Invoked as ExecStartPre by the exact systemd sandbox on an ephemeral CI VM.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const net=require('node:net');
for(const p of [
  '/var/lib/kapsapp/presentation-demo-fixture.db',
  '/var/www/KapsApp/presentation-demo-fixture',
  '/opt/minecraft/presentation-demo-fixture',
  '/run/kapsapp-presentation-demo-host-fixture',
]){
  assert.throws(()=>fs.readFileSync(p),e=>['EACCES','EPERM','ENOENT'].includes(e.code),'unexpected access: '+p);
}
assert.throws(()=>fs.writeFileSync('/opt/kapsapp-presentation-demo/forbidden','x'),e=>['EACCES','EPERM','EROFS'].includes(e.code));
const server=net.createServer();
const timeout=setTimeout(()=>process.exit(2),5000);
server.once('error',e=>{
  clearTimeout(timeout);
  assert.ok(['EACCES','EPERM','EAFNOSUPPORT','EINVAL'].includes(e.code),'unexpected network denial: '+e.code);
  console.log('SANDBOX: production paths unreadable, installation unwritable, IP socket creation denied');
});
server.listen(0,'127.0.0.1',()=>{console.error('TCP sockets unexpectedly allowed');process.exit(1);});
