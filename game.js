(() => {
  const canvas = document.querySelector('#scene');
  const ctx = canvas.getContext('2d');
  const $ = (s) => document.querySelector(s);
  const ui = { timer: $('#timer'), timerFill: $('#timerFill'), energyFill: $('#energyFill'), energyNum: $('#energyNum'), waterFill: $('#waterFill'), waterNum: $('#waterNum'), condition: $('#conditionText'), location: $('#location'), dialogue: $('#dialogue'), caption: $('#dialogueCaption'), signal: $('#signal'), coord: $('#sceneCoord'), hint: $('#sceneHint'), objective: $('#objective'), steps: $('#stepCount'), dock: $('#actionDock'), toast: $('#toast'), intro: $('#introOverlay'), ending: $('#endingOverlay') };
  const roomNames = ['ATRIO · NIVEL 0', 'PASILLO ESTE · NIVEL 0', 'ESCALERA DE SERVICIO · NIVEL -1', 'SALA DE MÁQUINAS · NIVEL -1'];
  const coords = ['SECTOR A–01', 'SECTOR A–03', 'SECTOR B–02', 'SECTOR B–04'];
  let W = 0, H = 0, dpr = 1, started = false, ended = false, soundOn = false;
  let state = freshState(), lastFrame = 0, lastTalkAt = 0, audioCtx = null, osc = null, gain = null;
  const dust = Array.from({length: 70}, () => ({x:Math.random(),y:Math.random(),r:.5+Math.random()*1.8,v:.15+Math.random()*.55,a:.12+Math.random()*.36}));
  function freshState(){ return {stage:0, rubble:0, energy:78, water:8, elapsed:0, penalty:0, wounds:0, route:'', rescue:0, x:.49,y:.76, shake:0, steps:0}; }
  function resize(){ dpr=Math.min(devicePixelRatio||1,2); W=innerWidth;H=innerHeight;canvas.width=Math.floor(W*dpr);canvas.height=Math.floor(H*dpr);ctx.setTransform(dpr,0,0,dpr,0,0); }
  addEventListener('resize',resize); resize();
  function remain(){return Math.max(0,600-state.elapsed-state.penalty)}
  function fmt(n){const s=Math.ceil(n);return `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`}
  function updateHud(){
    const left=remain(); ui.timer.textContent=fmt(left); ui.timer.style.color=left<100?'#e98473':'';ui.timerFill.style.width=`${Math.max(0,left/6)}%`;ui.timerFill.style.background=left<100?'#e98473':'';
    state.water=Math.min(100,8+((600-left)/600)*88);ui.waterFill.style.width=`${state.water}%`;ui.waterNum.textContent=`${Math.round(state.water).toString().padStart(2,'0')}%`;
    ui.energyFill.style.width=`${state.energy}%`;ui.energyNum.textContent=Math.round(state.energy);ui.condition.textContent=state.wounds>1?'HERIDO · RESPIRACIÓN CORTA':state.wounds?'GOLPEADO':'HERIDO LEVE';
    ui.location.textContent=roomNames[state.stage];ui.coord.textContent=coords[state.stage];
    ui.signal.textContent=state.water>75?'▁ ▂ ▃':state.water>48?'▂ ▄ ▅':'▂ ▄ ▆';
    if(left<=0&&started&&!ended)finish(false);
  }
  function message(text){ui.toast.textContent=text;ui.toast.classList.add('show');clearTimeout(message.timeout);message.timeout=setTimeout(()=>ui.toast.classList.remove('show'),2100)}
  function setDialogue(text,caption){ui.dialogue.textContent=`— ${text}`;ui.caption.textContent=caption||'La voz llega entre el polvo y el agua.';}
  function options(){
    if(ended||!started)return;
    let list=[];
    if(state.stage===0){
      ui.objective.textContent=state.rubble<2?'Abre un paso entre los escombros.':'El hueco es suficiente. Encuentra a Mara.';ui.steps.textContent=`${String(Math.min(state.rubble+1,2)).padStart(2,'0')} / 04`;ui.hint.textContent='Las vigas crujen cada vez que las mueves';
      list.push({key:'E',title:state.rubble<2?'Apartar escombros':'Avanzar por el hueco',note:state.rubble<2?'18 s · 10 energía · despacio y con cuidado':'Cruza al pasillo',action:state.rubble<2?'dig':'advance',disabled:state.rubble<2&&state.energy<10});
      list.push({key:'F',title:'Forzar pared debilitada',note:'45 s · 20 energía · riesgo de derrumbe',action:'force',disabled:state.energy<20});
    } else if(state.stage===1){
      ui.objective.textContent='Un cable chisporrotea sobre el único paso.';ui.steps.textContent='02 / 04';ui.hint.textContent='El agua ya cubre el suelo del pasillo';
      list.push({key:'E',title:'Aislar el cable con tela',note:'24 s · 8 energía · ruta segura',action:'safeWire',disabled:state.energy<8});
      list.push({key:'F',title:'Deslizarte bajo la viga',note:'12 s · 14 energía · posibilidad de lesión',action:'dashWire',disabled:state.energy<14});
    } else if(state.stage===2){
      ui.objective.textContent='La voz de Mara llega desde la sala inundada.';ui.steps.textContent='03 / 04';ui.hint.textContent='Elige tu ruta: segura o directa';
      list.push({key:'E',title:'Bajar por la escalera',note:'42 s · 10 energía · ruta estable',action:'stairs',disabled:state.energy<10});
      list.push({key:'F',title:'Cruzando la cocina inundada',note:'18 s · 17 energía · cables bajo el agua',action:'kitchen',disabled:state.energy<17});
    } else {
      ui.objective.textContent=state.rescue<3?`Libera a Mara del agua. (${state.rescue}/3)`:'La tienes. ¡Sácala de aquí!';ui.steps.textContent='04 / 04';ui.hint.textContent=state.rescue<3?'Sujétala. No la sueltes.':'Último esfuerzo: ponla a salvo';
      list.push({key:'E',title:state.rescue<3?'Sujetar a Mara':'Sacar a Mara del agua',note:state.rescue<3?`Secuencia de rescate · ${state.rescue}/3 · mantener pulso`:'Un último esfuerzo. Ahora.',action:'rescue'});
      if(state.energy<75)list.push({key:'F',title:'Recuperar el aliento',note:'20 s · +18 energía · el agua sigue subiendo',action:'rest'});
    }
    if(state.energy<27&&state.stage<3)list.push({key:'R',title:'Parar y respirar',note:'20 s · +22 energía · cada segundo cuenta',action:'rest'});
    ui.dock.innerHTML='';list.forEach((o,i)=>{const b=document.createElement('button');b.className='action-btn';b.disabled=!!o.disabled;b.innerHTML=`<span class="key">${o.key}</span><strong>${o.title}</strong><small>${o.note}</small>`;b.addEventListener('click',()=>act(o.action));ui.dock.appendChild(b)});
  }
  function doCost(sec,energy=0){state.penalty+=sec;state.energy=Math.max(0,state.energy-energy);state.steps++;if(remain()<=0){updateHud();return false}updateHud();return true;}
  function hurt(amount=1){state.wounds+=amount;state.energy=Math.max(0,state.energy-12*amount);state.shake=1;canvas.classList.add('shake');setTimeout(()=>canvas.classList.remove('shake'),600);}
  function act(name){if(!started||ended)return;
    if(name==='dig'){if(!doCost(18,10))return;state.rubble++;state.x=Math.min(.59,state.x+.035);message(state.rubble===1?'La viga cede. Un poco más.':'El hueco se abre. Puedes pasar.');setDialogue(state.rubble===1?'Leo... te escucho. ¿Estás bien?':'Oigo tus pasos. Creo que estás cerca.','Mara se aferra a tu voz.');}
    if(name==='advance'){if(!doCost(5,3))return;state.stage=1;state.x=.45;message('Te arrastras al pasillo.');setDialogue('Hay agua aquí... no sé cuánto más puedo aguantar.','Un golpe débil resuena desde el otro lado.');}
    if(name==='force'){if(!doCost(45,20))return;state.stage=1;state.rubble=2;state.x=.44;if(Math.random()<.58){hurt();message('¡Se desprende una viga! Te golpea al pasar.');setDialogue('¡Leo! ¡Leo, contéstame!','El estruendo apaga su voz por un instante.')}else{message('La pared cede. Sales entre una nube de polvo.');setDialogue('Sabía que vendrías...');}}
    if(name==='safeWire'){if(!doCost(24,8))return;state.stage=2;state.route='Escalera';state.x=.43;message('Aíslas el cable. Pasas con cuidado.');setDialogue('Te oigo cada vez más cerca. Tengo frío.','La corriente crepita detrás de ti.');}
    if(name==='dashWire'){if(!doCost(12,14))return;state.stage=2;state.route='Paso bajo';state.x=.51;if(Math.random()<.48){hurt();message('El cable te roza. Sigues adelante, aturdido.');setDialogue('¡Leo! No te pares... por favor.')}else{message('Te deslizas bajo la viga. Sin mirar atrás.');setDialogue('Estoy aquí. No me dejes sola.','Un arco azul ilumina el pasillo.');}}
    if(name==='stairs'){if(!doCost(42,10))return;state.stage=3;state.route='Escalera';state.x=.35;setDialogue('¡Leo! ¡Estoy aquí! El agua me llega al pecho.','La encuentras entre la espuma y los cascotes.');message('Bajas por la escalera de servicio.');}
    if(name==='kitchen'){if(!doCost(18,17))return;state.stage=3;state.route='Cocina';state.x=.37;if(Math.random()<.38){hurt();message('Una descarga te sacude. Caés, pero te levantas.');setDialogue('¡No, no, no! ¡Leo, responde!','Por un segundo, solo hay silencio.');}else{message('Cruzas la cocina antes de que suba más.');setDialogue('No puedo sentir los dedos...');}}
    if(name==='rest'){if(!doCost(20,0))return;state.energy=Math.min(100,state.energy+22);message('Respiras hondo. Tus manos dejan de temblar.');setDialogue('Leo... dime algo.','Un instante de silencio. Después, vuelves a moverte.');}
    if(name==='rescue'){
      if(state.rescue<3){if(!doCost(8,7))return;state.rescue++;state.energy=Math.max(0,state.energy-3);state.x=.42+state.rescue*.015;const lines=[['¡Estoy contigo! Mírame.','Mara logra mantener la cabeza fuera del agua.'],['A la cuenta de tres... te tengo.','Sus manos encuentran las tuyas bajo el agua.'],['No te suelto. Nunca.','Juntos, consiguen liberarla de los escombros.']];setDialogue(lines[state.rescue-1][0],lines[state.rescue-1][1]);message(state.rescue===3?'¡La has liberado! ¡Sácala!':'Tiras con todas tus fuerzas...');}
      else{if(!doCost(9,8))return;finish(true);}
    }
    options();updateHud();
  }
  function finish(ok){ended=true;ui.ending.classList.remove('hidden');$('#endingKicker').textContent=ok?'JUNTOS, AL FIN':'EL AGUA GANÓ';$('#endingTitle').textContent=ok?'La encontraste.':'No llegaste a tiempo.';$('#endingBody').textContent=ok?'La sacas del agua y la abrazas contra tu pecho. Por un momento, solo existe el sonido de sus respiraciones. Afuera, entre el polvo y las sirenas, todavía queda un futuro.':'El ruido del derrumbe se apaga. Dices su nombre, pero el agua ya no devuelve respuesta. En medio del silencio, recuerdas que no dejaste de intentarlo.';$('#endingStats').innerHTML=`TIEMPO RESTANTE&nbsp;&nbsp; ${fmt(remain())}<br>RUTA&nbsp;&nbsp; ${state.route||'A través de los escombros'}<br>ESTADO&nbsp;&nbsp; ${state.wounds?'Herido':'Agotado, pero en pie'}`;ui.dock.innerHTML='';if(soundOn)fadeSound();}
  function start(){if(started)return;started=true;ui.intro.classList.add('hidden');lastFrame=performance.now();lastTalkAt=Date.now();options();message('No hay tiempo que perder.');startSound();}
  $('#startButton').addEventListener('click',start);
  $('#restartButton').addEventListener('click',()=>{state=freshState();ended=false;started=true;ui.ending.classList.add('hidden');updateHud();options();lastFrame=performance.now();setDialogue('¿Leo? Estoy aquí... no puedo mover la pierna.','La voz llega desde algún lugar bajo el agua.');startSound();});
  const keys={};addEventListener('keydown',e=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))e.preventDefault();keys[e.key.toLowerCase()]=true;if(!started&&e.key==='Enter')start();if(e.repeat)return;if(e.key.toLowerCase()==='e'||e.key===' '){const b=ui.dock.querySelector('.action-btn:not(:disabled)');if(b)b.click()}if(e.key.toLowerCase()==='f'){const b=ui.dock.querySelectorAll('.action-btn:not(:disabled)')[1];if(b)b?.click()}if(e.key.toLowerCase()==='r'){const b=[...ui.dock.querySelectorAll('.action-btn')].find(x=>x.querySelector('.key')?.textContent==='R');b?.click()}});
  addEventListener('keyup',e=>keys[e.key.toLowerCase()]=false);
  $('#soundToggle').addEventListener('click',()=>{soundOn=!soundOn;$('#soundToggle').style.color=soundOn?'#d8e396':'';$('#soundToggle').querySelector('.sound-icon').textContent=soundOn?'♫':'◖';if(soundOn)startSound();else fadeSound()});
  function startSound(){if(!soundOn)return;try{audioCtx ||= new (window.AudioContext||window.webkitAudioContext)();audioCtx.resume();if(osc)return;osc=audioCtx.createOscillator();gain=audioCtx.createGain();osc.type='sine';osc.frequency.value=47;gain.gain.value=.0001;osc.connect(gain);gain.connect(audioCtx.destination);osc.start();gain.gain.setTargetAtTime(.016,audioCtx.currentTime,1.2)}catch(e){}}
  function fadeSound(){if(gain&&audioCtx){gain.gain.setTargetAtTime(.0001,audioCtx.currentTime,.25);osc?.stop(audioCtx.currentTime+1);osc=null}}
  function draw(){
    const t=performance.now()/1000, water=state.water/100, stage=state.stage;
    const sx=W/1000,sy=H/600;ctx.setTransform(dpr*sx,0,0,dpr*sy,0,0);const g=ctx;
    let bg=g.createLinearGradient(0,0,1000,600);bg.addColorStop(0,'#44483f');bg.addColorStop(.38,'#272e2a');bg.addColorStop(1,'#141a18');g.fillStyle=bg;g.fillRect(0,0,1000,600);
    // Broken concrete room, floor planes and fractured walls
    g.fillStyle='#383b35';g.beginPath();g.moveTo(100,70);g.lineTo(901,60);g.lineTo(848,510);g.lineTo(138,530);g.closePath();g.fill();
    g.fillStyle='#55574f';g.beginPath();g.moveTo(100,70);g.lineTo(305,64);g.lineTo(267,190);g.lineTo(106,230);g.closePath();g.fill();
    g.fillStyle='#4b4d45';g.beginPath();g.moveTo(700,64);g.lineTo(900,60);g.lineTo(862,208);g.lineTo(710,183);g.closePath();g.fill();
    g.fillStyle='#30332e';g.beginPath();g.moveTo(105,230);g.lineTo(268,190);g.lineTo(393,227);g.lineTo(510,201);g.lineTo(708,183);g.lineTo(862,208);g.lineTo(846,510);g.lineTo(140,525);g.closePath();g.fill();
    // floor tile cracks
    g.strokeStyle='rgba(190,185,160,.12)';g.lineWidth=1;for(let i=0;i<8;i++){let x=160+i*95;g.beginPath();g.moveTo(x,250);g.lineTo(x-25+(i%3)*20,510);g.stroke()}for(let j=0;j<4;j++){g.beginPath();g.moveTo(140,285+j*54);g.lineTo(850,270+j*58);g.stroke()}
    // distant cold light
    const light=g.createRadialGradient(530,165,10,530,165,360);light.addColorStop(0,'rgba(189,191,155,.18)');light.addColorStop(1,'rgba(189,191,155,0)');g.fillStyle=light;g.fillRect(100,50,800,470);
    // stage-specific scenery
    if(stage===0){drawBeam(190,255,360,382,-.12);drawBeam(560,218,733,305,.14);drawDebris(340,355,1);drawDebris(650,390,2);drawCable(405,230,610,440,t);drawDoor(760,140);}
    if(stage===1){drawBeam(190,223,520,280,.03);drawDebris(300,335,1);drawCable(475,185,650,408,t);drawDoor(770,160);drawHazard(665,355,t);}
    if(stage===2){drawBeam(215,230,400,280,.08);drawDebris(320,372,1);drawStairs(687,240);drawDoor(770,170);drawCable(520,215,590,395,t);}
    if(stage===3){drawDebris(270,360,1);drawBeam(615,230,760,300,-.12);drawDoor(762,154);drawPartner(t);}
    // water occupies lower floor and rises
    const top=474-water*205;const wg=g.createLinearGradient(0,top,0,530);wg.addColorStop(0,'rgba(76,145,145,.08)');wg.addColorStop(.3,'rgba(49,120,128,.34)');wg.addColorStop(1,'rgba(27,78,87,.66)');g.fillStyle=wg;g.beginPath();g.moveTo(140,top+15);g.quadraticCurveTo(360,top-5+Math.sin(t*1.7)*5,515,top+9);g.quadraticCurveTo(690,top+19,850,top-5+Math.cos(t*1.3)*5);g.lineTo(846,515);g.lineTo(140,525);g.closePath();g.fill();g.strokeStyle='rgba(133,198,189,.53)';g.lineWidth=1.5;g.beginPath();g.moveTo(140,top+15);g.quadraticCurveTo(360,top-5+Math.sin(t*1.7)*5,515,top+9);g.quadraticCurveTo(690,top+19,850,top-5+Math.cos(t*1.3)*5);g.stroke();
    for(let i=0;i<8;i++){let x=(i*127+t*12)%710+140,y=top+20+(i*43)%95;if(y<507){g.strokeStyle=`rgba(165,214,205,${.06+water*.14})`;g.beginPath();g.ellipse(x,y,7+i%4*3,1.5,0,0,Math.PI*2);g.stroke()}}
    // character, flashlight cone
    const px=state.x*1000,py=state.y*600;g.save();g.translate(px,py);g.rotate(-.16+Math.sin(t*1.7)*.025);g.fillStyle='rgba(225,210,157,.12)';g.beginPath();g.moveTo(8,-7);g.lineTo(260,-158);g.lineTo(344,-97);g.lineTo(12,1);g.closePath();g.fill();g.fillStyle='#111513';g.beginPath();g.ellipse(0,13,16,6,0,0,Math.PI*2);g.fill();g.fillStyle='#a5a18e';g.beginPath();g.ellipse(0,1,7,9,0,0,Math.PI*2);g.fill();g.fillStyle='#292d29';g.beginPath();g.ellipse(0,15,10,13,0,0,Math.PI*2);g.fill();g.strokeStyle='#c9c6aa';g.lineWidth=3;g.beginPath();g.moveTo(3,14);g.lineTo(12,7);g.stroke();g.restore();
    if(stage===3){g.strokeStyle='rgba(225,232,210,.16)';g.beginPath();g.moveTo(px+9,py+10);g.lineTo(690,365);g.stroke()}
    // dust particles in light
    dust.forEach(p=>{p.y-=p.v*.0015;if(p.y<.13)p.y=.81;let x=p.x*1000,y=p.y*600;g.fillStyle=`rgba(230,225,199,${p.a*(.5+.5*Math.sin(t+p.x*9))})`;g.beginPath();g.arc(x,y,p.r,0,Math.PI*2);g.fill()});
    // faint cinematic grain
    if(state.shake>0)state.shake=Math.max(0,state.shake-.012);
    requestAnimationFrame(draw);
  }
  function drawBeam(x,y,x2,y2,rot){ctx.save();ctx.translate(x,y);ctx.rotate(rot);ctx.fillStyle='#706b5e';ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(x2-x,0);ctx.lineTo(x2-x+4,25);ctx.lineTo(-8,29);ctx.closePath();ctx.fill();ctx.fillStyle='#353630';ctx.fillRect(8,26,x2-x-10,6);ctx.restore();}
  function drawDebris(x,y,k){ctx.save();ctx.translate(x,y);for(let i=0;i<8;i++){let a=i*2.4+k;let r=15+(i*17)%42;ctx.fillStyle=['#626056','#777165','#4d5049','#8b8370'][i%4];ctx.beginPath();ctx.moveTo(Math.cos(a)*r,Math.sin(a)*r*.55);ctx.lineTo(Math.cos(a+.7)*(r+14),Math.sin(a+.7)*(r+14)*.55);ctx.lineTo(Math.cos(a+1.5)*(r-5),Math.sin(a+1.5)*(r-5)*.55);ctx.closePath();ctx.fill()}ctx.restore();}
  function drawCable(x,y,x2,y2,t){ctx.strokeStyle='#161a17';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(x,y);ctx.bezierCurveTo(x-42,y+75,x2+34,y2-80,x2,y2);ctx.stroke();ctx.strokeStyle='#bb9f56';ctx.lineWidth=1;ctx.stroke();if(Math.sin(t*8)>.6){ctx.fillStyle='rgba(181,215,151,.76)';ctx.shadowColor='#b8e3b6';ctx.shadowBlur=15;ctx.beginPath();ctx.arc(x2,y2,4,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0}}
  function drawDoor(x,y){ctx.fillStyle='#161a18';ctx.fillRect(x,y,68,124);ctx.strokeStyle='#8c8a7b';ctx.lineWidth=4;ctx.strokeRect(x,y,68,124);ctx.fillStyle='#55564e';ctx.fillRect(x+8,y+8,52,105);ctx.fillStyle='#c6b775';ctx.beginPath();ctx.arc(x+51,y+64,3,0,Math.PI*2);ctx.fill()}
  function drawHazard(x,y,t){ctx.fillStyle='rgba(191,103,54,.36)';ctx.beginPath();ctx.ellipse(x,y,38,10,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='rgba(232,133,61,.6)';ctx.beginPath();ctx.ellipse(x+3,y-3,18,8,0,0,Math.PI*2);ctx.fill()}
  function drawStairs(x,y){ctx.fillStyle='#626157';ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+120,y+20);ctx.lineTo(x+95,y+170);ctx.lineTo(x-22,y+140);ctx.closePath();ctx.fill();ctx.strokeStyle='#aaa58f';ctx.lineWidth=2;for(let i=0;i<6;i++){ctx.beginPath();ctx.moveTo(x-13+i*3,y+22+i*23);ctx.lineTo(x+112-i*3,y+36+i*23);ctx.stroke()}}
  function drawPartner(t){ctx.save();ctx.translate(693,355+Math.sin(t*1.7)*2);ctx.fillStyle='rgba(114,173,170,.22)';ctx.beginPath();ctx.ellipse(0,10,55,18,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#343d3a';ctx.beginPath();ctx.ellipse(0,6,24,12,-.16,0,Math.PI*2);ctx.fill();ctx.fillStyle='#b8a896';ctx.beginPath();ctx.arc(20,-3,8,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#b9aa94';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(7,4);ctx.lineTo(-16,-4);ctx.stroke();ctx.fillStyle='rgba(202,214,201,.24)';ctx.beginPath();ctx.arc(20,-3,14+Math.sin(t*3)*2,0,Math.PI*2);ctx.fill();ctx.restore()}
  let prevTime=performance.now();function tick(now){const dt=(now-prevTime)/1000;prevTime=now;if(started&&!ended){state.elapsed+=Math.max(0,Math.min(dt,.5));let dx=0,dy=0;if(keys.w||keys.arrowup)dy-=1;if(keys.s||keys.arrowdown)dy+=1;if(keys.a||keys.arrowleft)dx-=1;if(keys.d||keys.arrowright)dx+=1;if(dx||dy){const mag=Math.hypot(dx,dy)||1;state.x=Math.max(.22,Math.min(.78,state.x+dx/mag*dt*.13));state.y=Math.max(.59,Math.min(.83,state.y+dy/mag*dt*.13));state.energy=Math.max(0,state.energy-dt*.42)}if(state.elapsed-lastTalkAt>52){lastTalkAt=state.elapsed;if(state.stage<3){let lines=state.water>55?['Leo... el agua me llega al cuello.','No puedo... tengo tanto frío.','Por favor, dime que ya casi llegas.']:['¿Sigues ahí?','Te escucho... sigue hablando.','Leo, tengo miedo.'];setDialogue(lines[Math.floor(Math.random()*lines.length)],'Su voz se quiebra entre la estática.')}else if(state.rescue<3)setDialogue('No puedo respirar... no me sueltes.','Un jadeo débil. El agua se cierra sobre ella.');}updateHud();}requestAnimationFrame(tick)}
  updateHud();options();requestAnimationFrame(draw);requestAnimationFrame(tick);
})();
