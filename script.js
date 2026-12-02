const $=i=>document.getElementById(i),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const UART='6e400001-b5a3-f393-e0a9-e50e24dcca9e',enc=new TextEncoder();
let dev,rx,connected=false,engaged=false,manual=false,q=Promise.resolve(),warnAt=0;
const say=(m,k='')=>{$('msg').textContent=m;$('msg').dataset.k=k};

/* login (tampilan saja, belum ada server) */
const enter=()=>{$('login').hidden=true;$('app').hidden=false};
$('lf').onsubmit=e=>{e.preventDefault();enter()};$('guest').onclick=enter;

/* bluetooth */
function send(d){
  if(!rx||!dev||!dev.gatt.connected){if(Date.now()-warnAt>3000){warnAt=Date.now();say('Belum terhubung ke micro:bit.','err')}return}
  q=q.then(()=>{const b=enc.encode(d+'\n');return rx.properties.write?rx.writeValue(b):rx.writeValueWithoutResponse(b)}).catch(e=>say('Gagal kirim: '+e.message,'err'));
}
function setConn(on,txt){
  connected=on;$('st').lastChild.textContent=txt||(on?'Terhubung':'Belum terhubung');
  $('st').classList.toggle('on',on);$('conn').textContent=on?'⏻ Putuskan':'⚡ Hubungkan';$('conn').classList.toggle('off',on);
  if(!on&&engaged)setMotor(false,true);
}
async function link(){
  setConn(false,'Menghubungkan…');let sv,err;
  for(let i=1;i<=3;i++){
    try{const g=await Promise.race([dev.gatt.connect(),sleep(15000).then(()=>{throw new Error('waktu habis')})]);sv=await g.getPrimaryService(UART);err=null;break}
    catch(e){err=e;if(e.name==='SecurityError'||e.name==='NotFoundError')break;await sleep(1200)}
  }
  if(err)throw err;
  const cs=await sv.getCharacteristics();
  rx=cs.find(c=>c.properties.write||c.properties.writeWithoutResponse);
  if(!rx)throw new Error('UART tidak punya jalur kirim');
  const tx=cs.find(c=>c.properties.notify);
  if(tx){try{await tx.startNotifications();tx.addEventListener('characteristicvaluechanged',e=>say('micro:bit: '+new TextDecoder().decode(e.target.value).trim()))}catch(e){}}
  setConn(true);say('Tersambung ke '+(dev.name||'micro:bit')+'. Tekan lingkaran tengah untuk menyalakan motor.','ok');
}
async function connect(){
  if(!navigator.bluetooth||!isSecureContext){say('Pakai Chrome/Edge lewat https atau localhost agar Bluetooth jalan.','err');return}
  try{
    manual=false;setConn(false,'Mencari…');
    dev=await navigator.bluetooth.requestDevice({filters:[{namePrefix:'BBC micro:bit'},{namePrefix:'Calliope mini'},{services:[UART]}],optionalServices:[UART]});
    dev.addEventListener('gattserverdisconnected',onDisc);await link();
  }catch(e){
    say(({NotFoundError:'Tidak ada perangkat dipilih.',SecurityError:'Bluetooth diblokir. Buka lewat https atau localhost.',NetworkError:'Gagal menyambung. Nyalakan ulang micro:bit.'}[e.name])||('Gagal terhubung: '+e.message),'err');
    setConn(false);
  }
}
async function onDisc(){
  const was=connected;rx=null;setConn(false);releaseAll();
  if(manual||!was)return;say('Bluetooth terputus. Mencoba menyambung ulang…','err');
  for(let i=0;i<3;i++){await sleep(1500);try{await link();return}catch(e){}}
  say('Tidak bisa tersambung ulang. Tekan Hubungkan.','err');
}
$('conn').onclick=()=>{if(!connected){connect();return}manual=true;estop(true);dev.gatt.disconnect();say('Koneksi diputus.')};

/* motor & kecepatan */
function setMotor(on,quiet){
  if(on&&!connected){say('Hubungkan micro:bit dulu.','err');return}
  engaged=on;$('pw').classList.toggle('on',on);$('pw').setAttribute('aria-pressed',on);$('mt').textContent=on?'Motor menyala':'Motor mati';
  if(connected)send(on?'motor:1':'motor:0');if(!quiet)say(on?'Motor menyala.':'Motor mati.',on?'ok':'');
}
$('pw').onclick=()=>setMotor(!engaged);
function setSpeed(v,send_=true){
  v=Math.max(0,Math.min(100,Math.round(v)));$('spd').value=v;$('spd').style.setProperty('--f',v+'%');$('sv').textContent=v+'%';
  if(send_){send('speed:'+v);say('Kecepatan '+v+'%.')}
}
$('spd').oninput=e=>setSpeed(e.target.value,false);
$('spd').onchange=e=>setSpeed(e.target.value);
$('up').onclick=()=>setSpeed(+$('spd').value+25);
$('dn').onclick=()=>setSpeed(+$('spd').value-25);

/* arah: tombol + keyboard */
const NAMES={up:'Maju',down:'Mundur',left:'Belok kiri',right:'Belok kanan'},dirs={tombol:{},keyboard:{}};
const anyDir=d=>Object.values(dirs).some(s=>s[d]);
function setDir(src,d,on){
  const was=anyDir(d);dirs[src][d]=on;const now=anyDir(d);if(was===now)return;
  send(now?d.toUpperCase():d);const b=document.querySelector('.dpad [data-d='+d+']');if(b)b.classList.toggle('act',now);
  if(now)say(NAMES[d]+'.');
}
function releaseAll(){for(const s in dirs)for(const d in dirs[s])if(dirs[s][d])setDir(s,d,false)}
function estop(quiet){releaseAll();send('STOP');send('stop');if(!quiet)say('STOP! Semua gerakan dihentikan.','err')}
$('stop').onclick=()=>estop();
$('clr').onclick=()=>say('Siap.');

document.querySelectorAll('.dpad [data-d]').forEach(b=>{
  const d=b.dataset.d,on=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);setDir('tombol',d,true)},off=()=>setDir('tombol',d,false);
  b.addEventListener('pointerdown',on);['pointerup','pointercancel','lostpointercapture'].forEach(t=>b.addEventListener(t,off));
});
const KM={ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down',ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right'};
addEventListener('keydown',e=>{
  if($('app').hidden||(e.target.tagName==='INPUT'&&e.target.type!=='range'))return;
  if(e.code==='Space'){e.preventDefault();estop();return}
  const d=KM[e.code];if(!d||e.repeat)return;e.preventDefault();setDir('keyboard',d,true);
});
addEventListener('keyup',e=>{const d=KM[e.code];if(d)setDir('keyboard',d,false)});
addEventListener('blur',releaseAll);