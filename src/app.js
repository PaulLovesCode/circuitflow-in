import {clone,fmt,zfmt,pfmt,mag,phase,div,neg,validate,solve,analyze,transient,example} from './engine.js';
import {esc,units,types,color,displayPart,routes,bounds,svgContent,arrange,paletteIcon} from './schematic.js';
import {spiceNetlist} from './spice.js';
const $=id=>document.getElementById(id),NS='http://www.w3.org/2000/svg';
const toolNames={select:'Select / move',node:'Junction',W:'Wire',R:'Resistor',V:'Voltage source',I:'Current source',C:'Capacitor',L:'Inductor'},keyMap={v:'select',n:'node',w:'W',r:'R',u:'V',i:'I',c:'C',l:'L'};
const defaults={R:10,V:12,I:1,W:0,C:.0001,L:.1};let circuit=example(),states=[],step=0,tool='select',pending=null,selected=null,editing=false,history=[],timer=null,zoom=1,pan={x:0,y:0},particles=[],lastT=0,drag=null,suppressClick=false,netView=false,collapsed=false,toastTimer,trans=null,timeIndex=0,config=null,recognition=null,imageData=null,aiReady=false,spiceReady=false,verificationNote='',runId=0,animationEpoch=0,placeRot=0,placeFlip=false,orthoWire=true,snapOn=true,ghostEnd=null,placing=null,mousePt={x:0,y:0},bendPts=[];
try{const saved=JSON.parse(localStorage.getItem('circuitflow-v1')||'null');if(saved){circuit=validate(saved,{allowEmpty:true});}}catch{}
$('tools').innerHTML=Object.entries(toolNames).map(([t,label])=>`<button class="tool ${t==='select'?'selected':''}" data-tool="${t}"><span class="symbol">${paletteIcon(t)}</span><span>${esc(label)}</span><kbd>${Object.entries(keyMap).find(([k,v])=>v===t)?.[0].toUpperCase()||''}</kbd></button>`).join('');
function toast(msg){$('toast').textContent=msg;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),3800)}
function setStatus(msg,warn=false){$('solveStatus').innerHTML=`<i></i> ${esc(msg)}`;$('solveStatus').classList.toggle('warn',warn)}
function save(){try{localStorage.setItem('circuitflow-v1',JSON.stringify(circuit));$('saveStatus').innerHTML='<i></i> Saved locally'}catch{$('saveStatus').textContent='Local save unavailable'}}
function snapshot(){history.push(clone(circuit));if(history.length>75)history.shift();$('undoBtn').disabled=false;}
function stop(){clearInterval(timer);timer=null;$('playBtn').textContent='▶';$('playBtn').title='Play solution'}
function setTool(t){tool=t;pending=null;placing=null;bendPts=[];const g=document.querySelector('.ghost-preview');if(g)g.style.display='none';document.querySelectorAll('[data-tool]').forEach(x=>x.classList.toggle('selected',x.dataset.tool===t));syncCanvasToggles?.();}
function current(){if(editing)return {circuit,kind:'edit',result:null,highlight:[]};if(trans){const p=trans.points[timeIndex];return {title:'Transient response',kind:'transient',circuit,result:p.result,highlight:[],description:trans.method,formula:`t = ${fmt(p.time)} s; Δt = ${fmt(trans.dt)} s`};}return states[step]||{circuit,kind:'edit',result:null,highlight:[]};}
function modeControls(){let m=$('mode').value;$('frequencyLabel').hidden=m!=='ac';$('durationLabel').hidden=m!=='transient';$('method').disabled=m==='transient';for(const o of $('method').options){o.disabled=m==='ac'&&['star','delta','max'].includes(o.value);}if($('method').selectedOptions[0]?.disabled)$('method').value='auto';}
function targets(){let old=$('target').value;const es=circuit.components.filter(e=>e.type!=='W');$('target').innerHTML=es.length?es.map(e=>`<option value="${esc(e.id)}">${esc(e.id)} · ${esc(displayPart(e))}</option>`).join(''):'<option value="">No component</option>';if(es.some(e=>e.id===old))$('target').value=old;else if(es.find(e=>['R','C','L'].includes(e.type)))$('target').value=es.find(e=>['R','C','L'].includes(e.type)).id;}
function settings(){return {mode:$('mode').value,frequency:Number($('frequency').value),duration:Number($('duration').value),samples:250,method:$('method').value,target:$('target').value};}
function markDirty(){stop();setStatus('Settings changed · solve again',true);}
function enterEdit(t='select'){stop();runId++;editing=true;trans=null;states=[];step=0;selected=null;verificationNote='';setTool(t);switchView(false);setStatus('Editing · solve after changes',true);render();}
function showError(e){$('analysisPanel').hidden=false;$('inspector').hidden=true;$('analysisPanel').innerHTML=`<div class="notice error"><b>Cannot solve this circuit</b><p>${esc(e.message||e)}</p></div><p>Review junctions, terminals, source values and analysis settings.</p>`;setStatus('Check circuit',true);}
function runSolve(quiet=false){stop();runId++;try{const o=settings();validate(circuit);if(o.mode==='transient'){trans=transient(circuit,o);states=[];timeIndex=0;step=0}else{trans=null;states=analyze(circuit,o);step=0;}config=o;editing=false;selected=null;verificationNote='';setTool('select');save();setStatus('Solved');render();if(!quiet)toast(trans?`Computed ${trans.points.length} time samples.`:`Computed ${states.length} circuit states.`)}catch(e){editing=true;states=[];trans=null;step=0;setTool('select');render();showError(e);if(!quiet)toast(e.message)}}
function toolHint(){if(!editing)return 'Select a component or junction to inspect its values. Press Edit schematic to draw.';if(tool==='node')return 'Click the canvas to place a junction. Drag junctions to move them. (G snap)';if(tool==='select')return 'Drag junctions to move. Click a component to edit values. Del removes selected. (G snap)';const from = pending ? (typeof pending==='string'?pending:'new point') : null;const extra = `  R rotate · F flip · Shift+bend · O ortho ${orthoWire?'on':'off'} · G snap ${snapOn?'on':'off'}`;if(tool==='W')return (from?`Click/drag to finish wire from ${from}.`:`Click or drag on the canvas to place a wire.`)+extra;return (from?`Click/drag to place the second terminal of ${toolNames[tool]} from ${from}.`:`Click or drag on the canvas to place ${toolNames[tool]}.`)+extra;}
function viewBox(c){let b=bounds(c);if(editing){const x=Math.min(0,b[0]),y=Math.min(0,b[1]);b=[x,y,Math.max(940,b[0]+b[2])-x,Math.max(510,b[1]+b[3])-y]}const w=b[2]/zoom,h=b[3]/zoom;return [b[0]+b[2]/2-w/2+pan.x,b[1]+b[3]/2-h/2+pan.y,w,h]}
function renderDiagram(old=null){const s=current(),svg=$('diagram'),c=s.circuit;svg.setAttribute('viewBox',viewBox(c).join(' '));$('zoomText').textContent=Math.round(zoom*100)+'%';const oldMarkup=old?.circuit&&old?.result?svgContent(old.circuit,old.result,{highlight:old.nextHighlight||[],showLabels:true}):null;svg.innerHTML=`<g class="schematic-main">${svgContent(c,s.result,{highlight:s.highlight,selected,pending})}</g>`;particles=[];let rs=routes(c);if(s.result){const group=document.createElementNS(NS,'g');group.setAttribute('class','particle-layer');svg.appendChild(group);rs.forEach(({e},i)=>{const ph=s.result.complex.currents[e.id];if(!ph||mag(ph)<1e-10)return;const p=svg.querySelector(`[data-flow-path="${i}"]`);if(!p)return;const len=p.getTotalLength();if(!len)return;const count=Math.min(12,Math.max(1,Math.floor(len/85)));for(let j=0;j<count;j++){const dot=document.createElementNS(NS,'circle');dot.setAttribute('r','3.6');dot.setAttribute('fill',e.type==='R'||e.type==='L'||e.type==='C'?color(e,i):'#f8d471');dot.setAttribute('class','particle');dot.style.filter=`drop-shadow(0 0 4px ${e.type==='R'||e.type==='L'||e.type==='C'?color(e,i):'#f8d471'})`;group.append(dot);particles.push({dot,p,len,offset:j*len/count,ph,ac:s.result.mode==='ac'});}})}
 // A reduction uses the old schematic as a ghost layer. Identified parts move to the replacement point, then disappear as the new schematic appears.
 if(oldMarkup&&s.replaced?.length&&s.highlight?.length&&!miniMotion()){const epoch=++animationEpoch,ghost=document.createElementNS(NS,'g');ghost.setAttribute('class','ghost');ghost.innerHTML=oldMarkup;const oldParts=[...ghost.querySelectorAll('[data-id]')];for(const e of oldParts)if(!s.replaced.includes(e.dataset.id))e.remove();for(const n of ghost.querySelectorAll('[data-node]'))n.remove();const replacement=[...svg.querySelectorAll('.schematic-main [data-id]')].filter(e=>s.highlight.includes(e.dataset.id));const cx=replacement.reduce((a,e)=>a+Number(e.dataset.centerX),0)/Math.max(1,replacement.length),cy=replacement.reduce((a,e)=>a+Number(e.dataset.centerY),0)/Math.max(1,replacement.length);svg.appendChild(ghost);replacement.forEach(g=>{g.style.opacity='0';g.style.transition='opacity .4s .45s ease'});oldParts.filter(g=>g.isConnected).forEach(g=>{const dx=cx-Number(g.dataset.centerX),dy=cy-Number(g.dataset.centerY);g.style.transition='transform .7s ease-in-out, opacity .65s ease';g.style.transformOrigin=`${g.dataset.centerX}px ${g.dataset.centerY}px`;requestAnimationFrame(()=>{g.style.transform=`translate(${dx}px,${dy}px) scale(.4)`;g.style.opacity='0'})});requestAnimationFrame(()=>replacement.forEach(g=>g.style.opacity='1'));setTimeout(()=>{if(epoch===animationEpoch)ghost.remove()},900/Number($('speed').value));}
 $('netlistView').textContent=netText(s.circuit,config||settings());}
function miniMotion(){return matchMedia('(prefers-reduced-motion: reduce)').matches}
function animate(t){const elapsed=Math.min(45,t-lastT||16);lastT=t;const on=$('flowToggle').checked&&!netView&&!miniMotion();for(const item of particles){const {ph,dot,p,len,ac}=item;const amp=ac?Math.SQRT2*(ph[0]*Math.cos(t/900)-ph[1]*Math.sin(t/900)):ph[0];dot.style.display=on?'':'none';if(!on)continue;const speed=Math.sign(amp)*elapsed*.036*Math.min(3.5,.5+Math.log1p(Math.abs(amp)))*Number($('speed').value);item.offset=(item.offset+speed+len)%len;const pos=p.getPointAtLength(item.offset);dot.setAttribute('cx',pos.x);dot.setAttribute('cy',pos.y);dot.setAttribute('opacity',ac?Math.min(1,.2+Math.abs(amp)/Math.max(1e-12,mag(ph))):'1')}requestAnimationFrame(animate)}requestAnimationFrame(animate);
function netText(c,o){return `* ${c.name||'CircuitFlow'} · ${o.mode.toUpperCase()}\n`+c.components.map(e=>`${e.id.padEnd(9)} ${e.a.padEnd(6)} ${e.b.padEnd(6)} ${e.type==='Z'?zfmt(e.z):fmt(e.value)} ${units[e.type]}${o.mode==='ac'&&['V','I'].includes(e.type)?' ∠ '+fmt(e.phase||0)+'°':''}`).join('\n')+'\n.end'}
function val(r,k,id){const z=r?.complex?.[k]?.[id];return z==null?'—':r.mode==='ac'?pfmt(z):fmt(z[0]);}
function finalResult(){return trans?current().result:states.at(-1)?.result}
function answerHtml(){const r=finalResult();if(!r)return '';const id=$('target').value,e=circuit.components.find(x=>x.id===id),q=$('quantity').value;if(!e&&q!=='equivalent')return '';let v,label,unit,detail='';if(q==='equivalent'){const srcs=circuit.components.filter(x=>['V','I'].includes(x.type));if(srcs.length!==1||srcs[0].type!=='V')return '<div class="answer"><div class="answer-label">INPUT EQUIVALENT</div><small>Use a single voltage source or choose Thevenin analysis for a designated load.</small></div>';const src=srcs[0],i=r.complex.currents[src.id];if(!i||mag(i)<1e-12)v='Open circuit (∞)';else{const z=div(r.complex.drops[src.id],neg(i));v=r.mode==='ac'?zfmt(z):fmt(z[0]);}label='Equivalent input impedance';unit='Ω';detail='Measured at the voltage-source terminals';}else if(q==='watts'){v=fmt(r.watts[id]);label=id+' · Real energy rate';unit='W';detail='Passive sign convention (negative = delivered).';}else {const k=q==='current'?'currents':'drops';v=val(r,k,id);label=id+' · '+(q==='current'?'Current A → B':'Voltage A − B');unit=q==='current'?'A':'V';detail=`${esc(e.a)} → ${esc(e.b)}${r.mode==='ac'?' · RMS ∠ phase':''}`;}return `<div class="answer"><div class="answer-label">${trans?'TIME SAMPLE':'TARGET RESULT'} · ${esc(label)}</div><strong>${esc(v)} ${unit}</strong><small>${detail}</small></div>`}
function matrixHtml(r){if(!r?.matrix)return '';const m=r.matrix,ac=r.mode==='ac',v=z=>ac?zfmt(z):fmt(z[0]);return `<details class="equations"><summary>View coefficient matrix</summary><div class="matrix-scroll"><table class="matrix-table"><thead><tr>${m.names.map(n=>`<th>${esc(n)}</th>`).join('')}<th>RHS</th></tr></thead><tbody>${m.A.map((row,i)=>`<tr>${row.map(x=>`<td>${esc(v(x))}</td>`).join('')}<td>${esc(v(m.b[i]))}</td></tr>`).join('')}</tbody></table></div></details>`}
function formulaHtml(text){return esc(text).replace(/_(eq|th|node|test|[A-Za-z][A-Za-z0-9]*)/g,'<sub>$1</sub>').replace(/\bI_C\b/g,'I<sub>C</sub>').replace(/;\s*/g,'<div class="formula-line"></div>')}
function renderPanel(){const s=current(),r=s.result;$('inspector').hidden=true;$('analysisPanel').hidden=false;$('rightHeading').textContent=editing?'Inspector':'Solution';$('verifyBadge').hidden=!r;$('verifyBadge').classList.toggle('bad',!r?.verified);$('verifyBadge').innerHTML=`<i></i> ${r?.verified?'KCL OK':'Check results'}`;if(selected&&(s.circuit.components.some(e=>e.id===selected)||s.circuit.nodes.some(n=>n.id===selected))){renderInspector(s);return}
 if(editing||!r){$('analysisPanel').innerHTML=`<h3 class="step-title">Build your circuit</h3><p class="step-desc">Place junctions, choose a component and connect two nodes. Click a component to edit its value and phase.</p><div class="notice">${esc(toolHint())}</div><div class="metrics"><div class="metric"><small>Junctions</small><strong>${circuit.nodes.length}</strong></div><div class="metric"><small>Components</small><strong>${circuit.components.length}</strong></div></div><div class="section-label">ANALYSIS</div><p>Select the analysis mode and solution method, then choose Solve circuit.</p>`;return}
 const rows=s.circuit.components.map((e,i)=>`<tr data-id="${esc(e.id)}"><td><span style="background:${color(e,i)}"></span>${esc(e.id)}</td><td>${esc(val(r,'currents',e.id))}</td><td>${esc(val(r,'drops',e.id))}</td></tr>`).join('');const equations=(s.kind==='equation'||s.kind==='solve')&&r.equations?.length?`<div class="section-label">NETWORK EQUATIONS</div>${r.equations.map(e=>`<div class="eq-row">${esc(e.text)}</div>`).join('')}${matrixHtml(r)}`:'';$('analysisPanel').innerHTML=`${answerHtml()}<div class="step-eyebrow">${trans?'TIME-DOMAIN SAMPLE':s.kind==='final'?'FINAL RESULT':s.kind==='original'?'ORIGINAL NETWORK':s.kind==='theorem'?'THEOREM WORKFLOW':'SOLUTION STAGE'} · ${trans?fmt(trans.points[timeIndex].time)+' s':String(step+1).padStart(2,'0')}</div><div class="step-title">${esc(s.title)}</div><p class="step-desc">${esc(s.description)}</p>${s.formula?`<div class="math-box">${formulaHtml(s.formula)}</div>`:''}${s.nextHighlight?.length?`<div class="notice">Next transformation: ${esc(s.nextHighlight.join(', '))}</div>`:''}${equations}<div class="section-label">BRANCH VALUES · ${r.mode==='ac'?'RMS ∠ PHASE':'SIGNED A → B'}</div><table class="branch-table"><thead><tr><th>Part</th><th>I (A)</th><th>ΔV (V)</th></tr></thead><tbody>${rows}</tbody></table><div class="verification">${r.verified?'✓':'!'} KCL residual: ${fmt(r.maxResidual)} A<br>Energy balance: ${fmt(r.balance)} W${r.mode==='ac'?` · ${fmt(r.reactiveBalance)} var`:''}${s.comparison?`<br>${s.comparison.passed?'✓':'!'} Equivalent error: ${fmt(s.comparison.error)} A`:''}</div>`;document.querySelectorAll('#analysisPanel tr[data-id]').forEach(el=>el.onclick=()=>{selected=el.dataset.id;renderDiagram();renderPanel()});}
function renderInspector(s){const e=s.circuit.components.find(e=>e.id===selected),n=s.circuit.nodes.find(n=>n.id===selected),r=s.result;const el=$('inspector');$('analysisPanel').hidden=true;el.hidden=false;$('rightHeading').textContent='Inspector';const opts=id=>s.circuit.nodes.map(n=>`<option value="${esc(n.id)}" ${n.id===id?'selected':''}>${esc(n.id)}</option>`).join('');el.innerHTML=`<button class="btn quiet" id="backInspector">‹ Back to ${editing?'circuit':'solution'}</button><h3 class="edit-form-title">${esc(selected)} · ${e?types[e.type]:'Junction'}</h3>${e?`<p>${esc(e.a)} → ${esc(e.b)} · ${esc(displayPart(e))}</p>`:''}${e&&editing?`<label class="field-label">Value (SI ${units[e.type]||'—'})<input id="valueInput" type="number" step="any" value="${e.value}" ${e.type==='W'?'disabled':''}></label>${['V','I'].includes(e.type)?`<label class="field-label">AC phase (degrees)<input id="phaseInput" type="number" step="any" value="${e.phase||0}"></label>`:''}<label class="field-label">Terminal A<select id="endA">${opts(e.a)}</select></label><label class="field-label">Terminal B<select id="endB">${opts(e.b)}</select></label><div class="dialog-actions"><button class="btn outline danger" id="deletePart">Delete</button><button class="btn primary" id="applyPart">Apply changes</button></div>`:n&&editing?`<p>Drag this junction on the canvas. Reference potential is used for voltage calculations.</p><button class="btn outline" id="groundBtn">${circuit.ground===n.id?'Clear reference':'Set as ground'}</button><div class="dialog-actions"><button class="btn outline danger" id="deleteNode">Delete junction</button></div>`:e&&r?`<div class="metric"><small>Current A → B</small><strong>${esc(val(r,'currents',e.id))} <span class="unit">A</span></strong></div><div class="metric"><small>Voltage A − B</small><strong>${esc(val(r,'drops',e.id))} <span class="unit">V</span></strong></div><div class="metric"><small>Real energy rate</small><strong>${fmt(r.watts[e.id])} <span class="unit">W</span></strong></div>${r.mode==='ac'&&r.complex.drops[e.id]?`<div class="notice">V = ${esc(zfmt(r.complex.drops[e.id]))} V<br>I = ${esc(zfmt(r.complex.currents[e.id]))} A</div>`:r.currents[e.id]===null?'<div class="notice">Ideal wire current is not uniquely determined.</div>':`<div class="notice">${r.currents[e.id]<0?'Current flows B → A.':r.currents[e.id]>0?'Current flows A → B.':'No current.'}</div>`}<button class="btn outline" id="makeTarget">Use as target</button>`:n&&r?`<div class="metric"><small>Potential relative to ${esc(r.ground)}</small><strong>${esc(val(r,'volts',n.id))} V</strong></div>`:''}`;
 $('backInspector').onclick=()=>{selected=null;renderDiagram();renderPanel()};if($('applyPart'))$('applyPart').onclick=()=>{const v=Number($('valueInput').value),ph=Number($('phaseInput')?.value||0),a=$('endA').value,b=$('endB').value;if(!Number.isFinite(v)||!Number.isFinite(ph)||(['R','C','L'].includes(e.type)&&v<=0)||a===b){toast('Enter a positive passive value and distinct terminals.');return}snapshot();Object.assign(e,{value:e.type==='W'?0:v,phase:ph,a,b});save();targets();render()};if($('deletePart'))$('deletePart').onclick=()=>{snapshot();circuit.components=circuit.components.filter(x=>x.id!==e.id);selected=null;save();targets();render()};if($('deleteNode'))$('deleteNode').onclick=()=>{snapshot();circuit.nodes=circuit.nodes.filter(x=>x.id!==n.id);circuit.components=circuit.components.filter(x=>x.a!==n.id&&x.b!==n.id);if(circuit.ground===n.id)delete circuit.ground;selected=null;save();targets();render()};if($('groundBtn'))$('groundBtn').onclick=()=>{snapshot();if(circuit.ground===n.id)delete circuit.ground;else circuit.ground=n.id;save();render()};if($('makeTarget'))$('makeTarget').onclick=()=>{if([...$('target').options].some(o=>o.value===e.id)){$('target').value=e.id;selected=null;renderPanel();renderWave();}else toast('Choose a component in the original circuit.');};}
function renderTimeline(){const list=$('stepList');$('timelineToggle').textContent=collapsed?'Expand ▾':'Collapse ▴';list.hidden=collapsed;if(editing){$('timelineCount').textContent='Edit mode';list.innerHTML='<p class="notice">Solve your circuit to generate the timeline.</p>';return}let ss=trans?Array.from({length:6},(_,i)=>{const t=Math.round(i*(trans.points.length-1)/5);return {title:`${fmt(trans.points[t].time)} s`,circuit,kind:'transient',t}}):states;$('timelineCount').textContent=trans?`${trans.points.length} samples`:`${states.length} stages`;list.innerHTML=ss.map((s,i)=>{const active=trans?Math.abs(s.t-timeIndex)<=Math.floor(trans.points.length/10):i===step;return `<button class="step-card ${active?'active':''}" data-step="${trans?s.t:i}"><div class="step-preview"><svg viewBox="${bounds(s.circuit).join(' ')}" aria-hidden="true">${svgContent(s.circuit,null,{mini:true,highlight:s.highlight})}</svg></div><div class="step-card-label"><span class="step-n">${String(i+1).padStart(2,'0')}</span><div><strong>${esc(s.title)}</strong><small>${trans?'Time sample':s.kind==='final'?'Branch results':s.circuit.components.length+' components'}</small></div></div></button>`}).join('');list.querySelectorAll('[data-step]').forEach(x=>x.onclick=()=>{stop();go(+x.dataset.step)});}
function renderWave(){let r=current().result,show=!editing&&r&&(r.mode==='ac'||Boolean(trans));$('wavePanel').hidden=!show;if(!show)return;const id=$('target').value,kind=$('waveType').value==='current'?'currents':'drops',unit=kind==='currents'?'A':'V';let points=[],maxT,marker=null;if(trans){maxT=trans.duration;points=trans.points.map(p=>[p.time,p.result.complex[kind][id]?.[0]??0]);$('waveDesc').textContent=`${id} · ${trans.method}`;marker=trans.points[timeIndex].time;$('timeControls').hidden=false;$('timeScrubber').max=trans.points.length-1;$('timeScrubber').value=timeIndex;$('timeValue').textContent=fmt(marker)+' s';}else{const rr=finalResult();const z=rr?.complex[kind][id];if(!z){$('wavePanel').hidden=true;return;}maxT=2/r.frequency;points=Array.from({length:201},(_,j)=>{const t=j*maxT/200,w=2*Math.PI*r.frequency*t;return [t,Math.SQRT2*(z[0]*Math.cos(w)-z[1]*Math.sin(w))]});$('waveDesc').textContent=`${id} · two cycles at ${fmt(r.frequency)} Hz · RMS phasor converted to instantaneous value`;$('timeControls').hidden=true;}$('waveUnit').textContent=`${$('waveType').value} (${unit})`;let min=Math.min(0,...points.map(p=>p[1])),max=Math.max(0,...points.map(p=>p[1]));if(max-min<1e-12){min=-1;max=1}const X=t=>73+t/maxT*900,Y=y=>16+(max-y)/(max-min)*142;let line=points.map((p,i)=>`${i?'L':'M'}${X(p[0]).toFixed(2)} ${Y(p[1]).toFixed(2)}`).join(' ');let grid=Array.from({length:5},(_,i)=>{const y=min+(max-min)*i/4,t=maxT*i/4;return `<line x1="73" x2="973" y1="${Y(y)}" y2="${Y(y)}" stroke="#263949" stroke-dasharray="4 4"/><text x="65" y="${Y(y)+4}" fill="#9caebf" text-anchor="end" font-size="11">${esc(fmt(y))}</text><line x1="${X(t)}" x2="${X(t)}" y1="16" y2="158" stroke="#263949" stroke-dasharray="4 4"/><text x="${X(t)}" y="177" fill="#9caebf" text-anchor="middle" font-size="11">${esc(fmt(t))} s</text>`}).join('');$('waveGraph').innerHTML=`${grid}<path d="${line}" stroke="#58e3bf" stroke-width="2.4" fill="none" vector-effect="non-scaling-stroke"/>${marker!==null?`<line x1="${X(marker)}" x2="${X(marker)}" y1="16" y2="158" stroke="#f3c36b" stroke-width="1.5" stroke-dasharray="4 4"/>`:''}`;}
function renderVerification(){if(editing){$('verificationText').textContent='Solve a circuit before running a numerical check.';return}if(trans){$('verificationText').textContent=verificationNote||`Backward Euler time integration · ${trans.points.every(p=>p.result.verified)?'all samples pass KCL and energy balance':'review residuals'}. ngspice cross-check currently supports DC and AC only.`;return}const r=states.at(-1),check=r?.crossCheck;$('verificationText').textContent=verificationNote||(check?.available?`${check.passed?'✓ Independent loop-current check passed':'Independent loop comparison differs'} · maximum difference ${fmt(check.maxError)} (V or A).`:`Loop cross-check unavailable: ${check?.reason||'not solved'}.`);}
function render(old=null){const s=current();$('projectName').textContent=circuit.name||'Untitled circuit';$('projectDesc').textContent=`${editing?$('mode').value.toUpperCase():(s.result?.mode||'dc').toUpperCase()} circuit · ${circuit.nodes.length} nodes · ${circuit.components.length} components`; $('modeBadge').innerHTML=`<i></i> ${editing?'EDIT MODE':trans?'TRANSIENT VIEW':'SOLUTION VIEW'}`;$('stepBadge').textContent=editing?'Build schematic':trans?`t = ${fmt(trans.points[timeIndex].time)} s`:`Step ${step+1} of ${states.length}`;$('flowLegend').textContent=s.result?.mode==='ac'?'AC flow (slowed)':'Conventional current';$('toolHint').textContent=toolHint();const count=trans?trans.points.length:states.length,pos=trans?timeIndex:step;$('scrubber').max=Math.max(0,count-1);$('scrubber').value=pos;$('scrubber').disabled=editing;$('position').textContent=editing?'—':`${pos+1} / ${count}`;for(const id of ['firstBtn','prevBtn'])$(id).disabled=editing||pos===0;for(const id of ['lastBtn','nextBtn'])$(id).disabled=editing||pos===count-1;$('playBtn').disabled=editing;$('undoBtn').disabled=!history.length;$('spiceBtn').disabled=editing||!!trans;$('spiceExport').disabled=editing;renderDiagram(old);renderPanel();renderTimeline();renderWave();renderVerification();updateGhost(mousePt);}
function go(i){if(editing)return;let old=current();if(trans)timeIndex=Math.max(0,Math.min(i,trans.points.length-1));else step=Math.max(0,Math.min(i,states.length-1));selected=null;render(!trans?old:null)}
function pos(){return trans?timeIndex:step}function endPos(){return (trans?trans.points.length:states.length)-1}
$('firstBtn').onclick=()=>{stop();go(0)};$('prevBtn').onclick=()=>{stop();go(pos()-1)};$('nextBtn').onclick=()=>{stop();go(pos()+1)};$('lastBtn').onclick=()=>{stop();go(endPos())};$('scrubber').oninput=e=>{stop();go(+e.target.value)};$('timeScrubber').oninput=e=>{stop();go(+e.target.value)};$('playBtn').onclick=()=>{if(timer){stop();return}if(pos()>=endPos())go(0);$('playBtn').textContent='Ⅱ';$('playBtn').title='Pause solution';timer=setInterval(()=>{if(pos()>=endPos()){stop();return;}go(pos()+(trans?3:1));},(trans?125:3200)/Number($('speed').value));};$('speed').onchange=()=>{if(timer){stop();$('playBtn').click()}};
$('solveBtn').onclick=()=>runSolve();$('editBtn').onclick=()=>enterEdit();$('newBtn').onclick=()=>{if(!confirm('Start a blank circuit? Use Undo to restore the previous circuit.'))return;snapshot();circuit={name:'Untitled circuit',nodes:[],components:[]};save();targets();enterEdit('node')};$('examples').onchange=e=>{snapshot();circuit=example(e.target.value);$('mode').value=['rc','rl'].includes(e.target.value)?'transient':e.target.value==='rlc'?'ac':'dc';$('method').value='auto';modeControls();targets();save();zoom=1;pan={x:0,y:0};runSolve(true)};$('undoBtn').onclick=()=>{if(history.length){circuit=history.pop();targets();save();enterEdit()}};$('layoutBtn').onclick=()=>{snapshot();circuit=arrange(circuit);zoom=1;pan={x:0,y:0};save();enterEdit();toast('Junctions arranged by connectivity. Drag to adjust.');};$('mode').onchange=()=>{modeControls();markDirty()};for(const id of ['method','frequency','duration'])$(id).onchange=markDirty;$('target').onchange=()=>{selected=null;renderPanel();renderWave();if(['thevenin','norton','max','superposition'].includes($('method').value))markDirty()};$('quantity').onchange=renderPanel;$('waveType').onchange=renderWave;
$('zoomIn').onclick=()=>{zoom=Math.min(3,zoom+.15);renderDiagram()};$('zoomOut').onclick=()=>{zoom=Math.max(.4,zoom-.15);renderDiagram()};$('fitBtn').onclick=()=>{zoom=1;pan={x:0,y:0};renderDiagram()};
function syncCanvasToggles(){ if(!$('orthoBtn')) return; $('orthoBtn').classList.toggle('active',orthoWire); $('orthoBtn').setAttribute('aria-pressed',String(orthoWire)); $('snapBtn').classList.toggle('active',snapOn); $('snapBtn').setAttribute('aria-pressed',String(snapOn)); $('flipBtn').classList.toggle('active',!!placeFlip); $('flipBtn').setAttribute('aria-pressed',String(!!placeFlip)); $('rotateBtn').title = `Rotate placement (R) · ${placeRot%180===0?'horizontal':'vertical'}`; }
$('rotateBtn').onclick=()=>{ placeRot=(placeRot+90)%360; syncCanvasToggles(); toast(`Placement axis: ${placeRot%180===0?'horizontal':'vertical'}`); updateGhost(mousePt); };
$('flipBtn').onclick=()=>{ placeFlip=!placeFlip; syncCanvasToggles(); toast(placeFlip?'Placement flip: on':'Placement flip: off'); updateGhost(mousePt); };
$('orthoBtn').onclick=()=>{ orthoWire=!orthoWire; syncCanvasToggles(); toast(orthoWire?'Orthogonal wire routing: on':'Orthogonal wire routing: off'); updateGhost(mousePt); };
$('snapBtn').onclick=()=>{ snapOn=!snapOn; syncCanvasToggles(); toast(snapOn?'Grid snap: on':'Grid snap: off'); };
syncCanvasToggles();
$('timelineToggle').onclick=()=>{collapsed=!collapsed;renderTimeline()};function switchView(on){netView=on;$('diagram').hidden=on;$('netlistView').hidden=!on;$('schematicTab').classList.toggle('selected',!on);$('netlistTab').classList.toggle('selected',on)}$('schematicTab').onclick=()=>switchView(false);$('netlistTab').onclick=()=>switchView(true);document.querySelectorAll('[data-tool]').forEach(btn=>btn.onclick=()=>{if(!editing)enterEdit(btn.dataset.tool);else{setTool(btn.dataset.tool);selected=null;render();syncCanvasToggles();}});
function svgPoint(event){const p=$('diagram').createSVGPoint();p.x=event.clientX;p.y=event.clientY;return p.matrixTransform($('diagram').getScreenCTM().inverse())}
function snapPt(pt,grid=10){return snapOn?{x:Math.round(pt.x/grid)*grid,y:Math.round(pt.y/grid)*grid}:{x:pt.x,y:pt.y};}
function snapNode(pt,bd=22){let best=null,dmin=bd;for(const n of circuit.nodes){const d=Math.hypot(n.x-pt.x,n.y-pt.y);if(d<dmin){dmin=d;best=n;}}return best;}
function orthoPath(a,b){if(!orthoWire) return [a,b]; const dx=Math.abs(b.x-a.x),dy=Math.abs(b.y-a.y); if(dx<0.01||dy<0.01) return [a,b];
  // choose elbow based on dominant direction / placement rotation
  if(placeRot%180===0) return [a,{x:b.x,y:a.y},b];
  return [a,{x:a.x,y:b.y},b];
}
function pathD(pts){return pts.map((p,i)=>`${i?'L':'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');} 
function idFor(prefix,items){let i=1;while(items.some(x=>x.id===prefix+i))i++;return prefix+i;}
function makeNodeAt(pt){const sp=snapPt(pt);const id=idFor('N',circuit.nodes);circuit.nodes.push({id,x:sp.x,y:sp.y});return id;}
$('diagram').addEventListener('pointerdown',ev=>{const n=ev.target.closest('[data-node]');const part=ev.target.closest('[data-id]');
  if((ev.shiftKey||ev.button===1)&&!n){drag={pan:true,x:ev.clientX,y:ev.clientY,original:{...pan},size:$('diagram').getBoundingClientRect().width,view:viewBox(current().circuit),moved:false};$('diagram').setPointerCapture(ev.pointerId);return;}
  if(editing&&tool==='select'&&n){drag={id:n.dataset.node,from:svgPoint(ev),before:clone(circuit),moved:false,vbox:$('diagram').getAttribute('viewBox')};$('diagram').setPointerCapture(ev.pointerId);return;}
  // Drag-to-place component/wire
  if(editing && tool!=='select' && tool!=='node' && !n && !part){
    const p=snapPt(svgPoint(ev));
    placing={tool, start:p, startId:snapNode(p,22)?.id||null, moved:false}; bendPts=[];
    $('diagram').setPointerCapture(ev.pointerId);
  }
});
function ensureGhost(){
  let g=$('diagram').querySelector('.ghost-preview');
  if(!g){g=document.createElementNS(NS,'g');g.setAttribute('class','ghost-preview');g.style.pointerEvents='none';g.style.opacity='0.85';$('diagram').appendChild(g);}
  return g;
}
function constrainByRot(start,end){
  if(!snapOn && !placing && !pending) return end;
  // when rotation axis is set, constrain to horizontal/vertical for cleaner placement
  const dx=end.x-start.x, dy=end.y-start.y;
  if(placeRot%180===0){ // horizontal preference
    if(Math.abs(dx) >= Math.abs(dy)) return {x:end.x,y:start.y};
    return {x:start.x,y:end.y};
  } else {
    if(Math.abs(dy) >= Math.abs(dx)) return {x:start.x,y:end.y};
    return {x:end.x,y:start.y};
  }
}
function ghostSymbol(start,end,type){
  const d = Math.hypot(end.x-start.x,end.y-start.y);
  if(d < 2) return '';
  const temp={nodes:[{id:'_a',x:start.x,y:start.y},{id:'_b',x:end.x,y:end.y}],components:[{id:'_p',type:type,value:defaults[type]??0,a:'_a',b:'_b',phase:0,rot:placeRot%180,flip:!!placeFlip}]};
  return svgContent(temp,null,{showLabels:false,highlight:[]});
}
function updateGhost(pt){
  const g=$('diagram').querySelector('.ghost-preview');
  if(!pending||!editing||tool==='select'||tool==='node'){ if(g) g.style.display='none'; ghostEnd=null; return; }
  const pn=typeof pending==='string'?circuit.nodes.find(n=>n.id===pending):pending;
  if(!pn){ if(g) g.style.display='none'; return; }
  const sp=snapPt(pt);
  const near=snapNode(sp,22);
  let end = near ? {x:near.x,y:near.y} : sp;
  // constrain placement axis when not snapping to an existing node (gives predictable footprints)
  if(!near && tool!=='W' && bendPts.length===0) end = constrainByRot({x:pn.x,y:pn.y}, end);
  ghostEnd=end;
  const gg=ensureGhost();
  const start={x:pn.x,y:pn.y};
  const pts=[start, ...bendPts, end];
  if(tool==='W'){
    const d = bendPts.length ? pathD(pts) : pathD(orthoPath(start,end));
    const bendDots = bendPts.map(bp=>`<circle cx="${bp.x}" cy="${bp.y}" r="3.5" fill="#E89A5A" fill-opacity=".35" stroke="#E89A5A"/>`).join('');
    gg.innerHTML = `<path d="${d}" fill="none" stroke="#E89A5A" stroke-width="2.4" stroke-dasharray="7 5" stroke-linecap="round"/>${bendDots}<circle cx="${end.x}" cy="${end.y}" r="4" fill="#E89A5A" fill-opacity=".35" stroke="#E89A5A"/>`;
  } else {
    // for components, draw bend path then symbol on last segment
    const lastStart = bendPts.length ? bendPts[bendPts.length-1] : start;
    const temp={nodes:[{id:'_a',x:lastStart.x,y:lastStart.y},{id:'_b',x:end.x,y:end.y}],components:[{id:'_p',type:tool,value:defaults[tool]??0,a:'_a',b:'_b',phase:0,rot:placeRot%180,flip:!!placeFlip}]};
    const sym = svgContent(temp,null,{showLabels:false,highlight:[]});
    const bendLine = bendPts.length ? `<path d="${pathD([start,...bendPts])}" fill="none" stroke="#E89A5A" stroke-width="1.5" stroke-dasharray="5 4" stroke-linecap="round" opacity=".55"/>` : '';
    // also show route guide for last segment
    const guide = `<path d="${pathD([lastStart,end])}" fill="none" stroke="#E89A5A" stroke-width="1.2" stroke-dasharray="4 4" stroke-linecap="round" opacity=".35"/>`;
    const bendDots = bendPts.map(bp=>`<circle cx="${bp.x}" cy="${bp.y}" r="3.5" fill="#E89A5A" fill-opacity=".35" stroke="#E89A5A"/>`).join('');
    gg.innerHTML = `${bendLine}${guide}<g opacity=".92">${sym}</g>${bendDots}`;
  }
  gg.style.display='';
}
$('diagram').addEventListener('pointermove',ev=>{const p=svgPoint(ev);mousePt=p;updateGhost(p);
 if(placing){
   const sp=snapPt(p);
   if(Math.hypot(sp.x-placing.start.x, sp.y-placing.start.y) > 8) placing.moved=true;
   if(placing.moved){
     pending = placing.startId || placing.start;
     updateGhost(sp);
   }
   return;
 }
 if(!drag)return;if(drag.pan){drag.moved=true;pan.x=drag.original.x-(ev.clientX-drag.x)*drag.view[2]/drag.size;pan.y=drag.original.y-(ev.clientY-drag.y)*drag.view[2]/drag.size;renderDiagram();return}const n=circuit.nodes.find(n=>n.id===drag.id);if(!n)return;if(Math.hypot(p.x-drag.from.x,p.y-drag.from.y)>2)drag.moved=true;if(drag.moved){const sp=snapPt(p);n.x=sp.x;n.y=sp.y;renderDiagram();$('diagram').setAttribute('viewBox',drag.vbox)}});
$('diagram').addEventListener('pointerup',(ev)=>{ 
  if(placing){
    const pl=placing; placing=null;
    if(pl.moved){
      suppressClick=true; setTimeout(()=>suppressClick=false,120);
      const p=snapPt(svgPoint(ev));
      const endNode = snapNode(p,22);
      let endPt = endNode ? {x:endNode.x,y:endNode.y} : (ghostEnd || p);
      if(!endNode && pl.tool!=='W' && bendPts.length===0) endPt = constrainByRot(pl.start, endPt);
      // commit component
      let startId = pl.startId;
      const needStart=!startId; const needEnd=!endNode;
      if(circuit.nodes.length + (needStart?1:0) + (needEnd?1:0) > 60){ toast('Maximum 60 junctions.'); pending=null; bendPts=[]; render(); return; }
      if(circuit.components.length >= 100){ toast('Maximum 100 components.'); pending=null; bendPts=[]; render(); return; }
      if(Math.hypot(endPt.x-pl.start.x,endPt.y-pl.start.y) < 10 && bendPts.length===0){ pending=null; bendPts=[]; render(); return; }
      snapshot();
      if(needStart) startId = makeNodeAt(pl.start);
      const endId = endNode ? endNode.id : makeNodeAt(endPt);
      if(startId!==endId){
        const eid=idFor(pl.tool,circuit.components);
        const comp={id:eid,type:pl.tool,value:defaults[pl.tool],a:startId,b:endId,phase:0,rot:placeRot%180,flip:!!placeFlip};
        if(bendPts.length) comp.bends=bendPts.slice();
        circuit.components.push(comp);
        pending=endId; selected=eid; bendPts=[]; targets();
      } else { pending=null; bendPts=[]; }
      save(); render();
      return;
    } else {
      // let click handler handle simple click placement
      pending = null;
      bendPts = [];
      return;
    }
  }
  if(!drag)return;const d=drag;drag=null;suppressClick=true;setTimeout(()=>suppressClick=false,80);if(!d.pan){if(d.moved){history.push(d.before);save()}selected=d.id;render();}
});$('diagram').addEventListener('pointercancel',()=>{drag=null; placing=null; pending=null; bendPts=[]; const g=document.querySelector('.ghost-preview'); if(g) g.style.display='none'; render();});$('diagram').addEventListener('click',ev=>{if(suppressClick)return;const node=ev.target.closest('[data-node]'),part=ev.target.closest('[data-id]');if(!editing){selected=node?.dataset.node||part?.dataset.id||null;renderDiagram();renderPanel();return}
  const p=snapPt(svgPoint(ev));
  const resolveNode=(pt)=>node?.dataset.node || snapNode(pt,22)?.id || null;
  if(tool==='node'){
    if(node){selected=node.dataset.node;render();return}
    if(circuit.nodes.length>=60)return toast('Maximum 60 junctions.');
    snapshot();
    selected=makeNodeAt(p); save(); render(); return;
  }
  if(tool!=='select'){
    const hitId = resolveNode(p);
    // avoid creating accidental nodes when clicking on an existing component body
    if(!hitId && part && !node){ toast('Click a junction or empty canvas to place a terminal.'); return; }
    if(!pending){
      if(hitId){ pending=hitId; selected=null; render(); updateGhost(mousePt); return; }
      if(circuit.nodes.length>=60) return toast('Maximum 60 junctions.');
      pending={x:p.x,y:p.y}; selected=null; bendPts=[]; render(); updateGhost(mousePt); return;
    }
    let startId = typeof pending==='string' ? pending : null;
    const endIdExisting = hitId;
    if(startId && endIdExisting===startId){ pending=null; bendPts=[]; render(); return; }

    // Manual bend points: Shift-click on empty canvas adds a bend. (Wire also supports bends by shift-click.)
    if(!endIdExisting && ev.shiftKey){
      const baseStart = typeof pending==='string'?circuit.nodes.find(n=>n.id===pending):pending;
      const bp = (tool!=='W' && bendPts.length===0 && baseStart) ? constrainByRot(baseStart, (ghostEnd||p)) : (ghostEnd||p);
      bendPts.push({x:bp.x,y:bp.y});
      updateGhost(mousePt);
      toast(`Bend point added (${bendPts.length}). Click a junction or canvas to finish.`);
      return;
    }

    let endPt = endIdExisting ? {x:snapNode(p,22).x,y:snapNode(p,22).y} : (ghostEnd || p);
    if(!endIdExisting && tool!=='W' && bendPts.length===0){ const startPt = typeof pending==='string' ? circuit.nodes.find(n=>n.id===pending) : pending; if(startPt) endPt = constrainByRot(startPt, endPt); }
    const needStart = !startId;
    const needEnd = !endIdExisting;
    const needed = (needStart?1:0) + (needEnd?1:0);
    if(circuit.nodes.length + needed > 60) return toast('Maximum 60 junctions.');
    if(circuit.components.length >= 100) return toast('Maximum 100 components.');
    if(needStart && needEnd && bendPts.length===0){ const dx=pending.x-endPt.x, dy=pending.y-endPt.y; if(Math.hypot(dx,dy)<10){ toast('Pick a different point for the second terminal.'); return; } }
    snapshot();
    if(needStart) startId = makeNodeAt(pending);
    const endId = endIdExisting || makeNodeAt(endPt);
    if(startId===endId){ pending=null; bendPts=[]; save(); render(); return; }
    const eid=idFor(tool,circuit.components);
    const comp={id:eid,type:tool,value:defaults[tool],a:startId,b:endId,phase:0,rot:placeRot%180,flip:!!placeFlip};
    if(bendPts.length) comp.bends=bendPts.slice();
    circuit.components.push(comp);
    // continue drawing from the end node for quick chaining
    pending=endId; selected=eid; bendPts=[]; save(); targets(); render(); return;
  }
  selected=node?.dataset.node||part?.dataset.id||null;renderPanel();renderDiagram()});
document.addEventListener('keydown',e=>{if(document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;
  if(keyMap[e.key.toLowerCase()]){if(!editing)enterEdit(keyMap[e.key.toLowerCase()]);else{setTool(keyMap[e.key.toLowerCase()]);render()}return}
  if(e.key==='Escape'){selected=null;pending=null;bendPts=[];render();return}
  if(e.key==='ArrowRight'&&!editing){stop();go(pos()+1);e.preventDefault();return}
  if(e.key==='ArrowLeft'&&!editing){stop();go(pos()-1);e.preventDefault();return}
  if((e.key==='Delete' || e.key==='Backspace') && editing && selected){
    e.preventDefault();
    const ecomp=circuit.components.find(x=>x.id===selected);
    const n=circuit.nodes.find(x=>x.id===selected);
    if(ecomp){snapshot();circuit.components=circuit.components.filter(x=>x.id!==selected);selected=null;save();targets();render();return}
    if(n){snapshot();circuit.nodes=circuit.nodes.filter(x=>x.id!==n.id);circuit.components=circuit.components.filter(x=>x.a!==n.id&&x.b!==n.id);if(circuit.ground===n.id)delete circuit.ground;selected=null;save();targets();render();return}
  }
  if(e.key.toLowerCase()==='r' && editing && tool!=='select' && tool!=='node'){ placeRot=(placeRot+90)%360; toast(`Placement axis: ${placeRot%180===0?'horizontal':'vertical'}`); updateGhost(mousePt); return; }
  if(e.key.toLowerCase()==='f' && editing && tool!=='select' && tool!=='node'){ placeFlip=!placeFlip; toast(placeFlip?'Placement flip: on':'Placement flip: off'); updateGhost(mousePt); return; }
  if(e.key.toLowerCase()==='o' && editing){ orthoWire=!orthoWire; toast(orthoWire?'Orthogonal wire routing: on':'Orthogonal wire routing: off'); updateGhost(mousePt); return; }
  if(e.key.toLowerCase()==='g' && editing){ snapOn=!snapOn; toast(snapOn?'Grid snap: on':'Grid snap: off'); return; }
});
function download(content,filename,mime='application/json'){const blob=new Blob([content],{type:mime}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function projectJson(){return {format:'CircuitFlow 1.0',circuit,analysis:settings(),states:editing||trans?undefined:states,transient:trans?{duration:trans.duration,dt:trans.dt,points:trans.points.map(p=>({time:p.time,currents:p.result.currents,drops:p.result.drops}))}:undefined};}
function standaloneSvg(s){return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bounds(s.circuit).join(' ')}" width="940" height="510"><rect x="-10000" y="-10000" width="20000" height="20000" fill="#0b121c"/><style>.hit,.node-hit{fill:none;stroke:none}.component text{user-select:none}</style>${svgContent(s.circuit,s.result,{highlight:s.highlight})}</svg>`}
function report(){const ss=editing?[current()]:trans?Array.from({length:6},(_,i)=>{const p=trans.points[Math.round(i*(trans.points.length-1)/5)];return {circuit,result:p.result,title:`t = ${fmt(p.time)} s`,formula:trans.method}}):states;return `<!doctype html><meta charset="utf-8"><title>CircuitFlow solution</title><style>body{font:16px system-ui,Arial;max-width:1050px;margin:30px auto;color:#203040;background:#f5f8fb;padding:0 16px}h1{font-size:30px}section{background:white;border:1px solid #cdd5df;border-radius:8px;padding:20px;margin:16px 0;break-inside:avoid}svg{display:block;width:100%;height:auto;border-radius:6px}table{border-collapse:collapse;width:100%;font-size:13px;margin-top:12px}th,td{border-bottom:1px solid #d2dce5;padding:6px;text-align:left}code{white-space:pre-wrap;color:#254251}p{line-height:1.55}@media print{body{background:white}section{break-inside:avoid}}</style><h1>${esc(circuit.name||'CircuitFlow solution')}</h1><p>Analysis: ${esc(config?.mode||settings().mode)} · Method: ${esc(config?.method||settings().method)}</p><p>${esc($('verificationText').textContent)}</p>${ss.map((s,i)=>`<section><h2>${i+1}. ${esc(s.title||'Original circuit')}</h2><p>${esc(s.description||'')}</p><p><b>${esc(s.formula||'')}</b></p>${standaloneSvg(s)}${s.result?`<table><thead><tr><th>Component</th><th>Current (A)</th><th>Voltage (V)</th></tr></thead><tbody>${s.circuit.components.map(e=>`<tr><td>${esc(e.id)}</td><td>${esc(val(s.result,'currents',e.id))}</td><td>${esc(val(s.result,'drops',e.id))}</td></tr>`).join('')}</tbody></table>`:''}</section>`).join('')}`}
$('exportBtn').onclick=()=>$('exportDialog').showModal();$('exportJson').onclick=()=>download(JSON.stringify(projectJson(),null,2),'circuitflow-project.json');$('exportSvg').onclick=()=>download(standaloneSvg(current()),'circuitflow-schematic.svg','image/svg+xml');$('exportHtml').onclick=()=>download(report(),'circuitflow-solution.html','text/html');$('guideBtn').onclick=()=>$('helpDialog').showModal();document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());
$('jsonBtn').onclick=()=>{$('jsonInput').value=JSON.stringify(circuit,null,2);$('jsonDialog').showModal()};$('jsonFile').onchange=async e=>{if(e.target.files[0])$('jsonInput').value=await e.target.files[0].text()};function importCandidate(obj){const project=obj.circuit?obj:{circuit:obj},c=clone(project.circuit);if(!c.nodes?.every(n=>Number.isFinite(n.x)&&Number.isFinite(n.y)))c.nodes=c.nodes.map((n,i)=>({id:typeof n==='string'?n:n.id,x:115+i*700/Math.max(1,c.nodes.length-1),y:245}));validate(c,{allowEmpty:true});snapshot();circuit=c;if(project.analysis){const a=project.analysis;for(const [key,val] of Object.entries(a))if(['mode','frequency','duration','method'].includes(key)&&$(key))$(key).value=String(val)}else if(c.analysis){if(['dc','ac','transient'].includes(c.analysis.mode))$('mode').value=c.analysis.mode;if(c.analysis.frequency>0)$('frequency').value=c.analysis.frequency;}modeControls();targets();const importedAnalysis=project.analysis||c.analysis;if(importedAnalysis?.target&&[...$('target').options].some(o=>o.value===importedAnalysis.target))$('target').value=importedAnalysis.target;if(importedAnalysis?.quantity&&[...$('quantity').options].some(o=>o.value===importedAnalysis.quantity))$('quantity').value=importedAnalysis.quantity;zoom=1;pan={x:0,y:0};save();enterEdit();toast('Imported candidate. Review and solve.');}
$('importJsonBtn').onclick=()=>{try{importCandidate(JSON.parse($('jsonInput').value));$('jsonDialog').close()}catch(e){toast(e.message)}};
async function checkServices(){try{const resp=await fetch('/api/status');const d=await resp.json();aiReady=Boolean(d.configured);spiceReady=Boolean(d.ngspice);$('aiStatus').textContent=aiReady?'Gemini is configured. The selected image is sent to Google only when you choose Recognize circuit.':'Gemini requires GEMINI_API_KEY in the local server environment. You can still preview the image and draw the circuit manually.';$('recognizeBtn').disabled=!aiReady||!imageData;$('spiceBtn').title=spiceReady?'Run independent ngspice comparison':'Requires ngspice installation (see README)';}catch{$('aiStatus').textContent='The local recognition service is unavailable.';aiReady=false;}}
$('uploadBtn').onclick=()=>{$('uploadDialog').showModal();checkServices()};async function setImage(file){if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8*1024*1024){toast('Choose a PNG, JPEG or WebP under 8 MB.');return}const reader=new FileReader();reader.onload=()=>{imageData={mimeType:file.type,data:String(reader.result).split(',')[1]};$('imagePreview').src=reader.result;$('imagePreview').hidden=false;$('recognitionReview').hidden=true;$('acceptRecognition').hidden=true;$('recognizeBtn').disabled=!aiReady;};reader.readAsDataURL(file)}$('imageFile').onchange=e=>setImage(e.target.files[0]);$('dropArea').ondragover=e=>{e.preventDefault();$('dropArea').style.borderColor='#55dfbd'};$('dropArea').ondragleave=()=>{$('dropArea').style.borderColor=''};$('dropArea').ondrop=e=>{e.preventDefault();$('dropArea').style.borderColor='';setImage(e.dataTransfer.files[0])};
function reviewImage(){try{const c=JSON.parse($('recognizedJson').value);validate(c);$('recognitionSvg').setAttribute('viewBox',bounds(c).join(' '));$('recognitionSvg').innerHTML=svgContent(c,null);$('acceptRecognition').disabled=false;}catch{$('acceptRecognition').disabled=true;}}$('recognizedJson').oninput=reviewImage;$('recognizeBtn').onclick=async()=>{if(!aiReady||!imageData)return;$('recognizeBtn').disabled=true;$('recognizeBtn').textContent='Recognizing...';try{const resp=await fetch('/api/recognize',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...imageData,question:$('question').value})});const d=await resp.json();if(!resp.ok)throw Error(d.error||'Recognition failed.');recognition=d.circuit;$('recognizedJson').value=JSON.stringify(recognition,null,2);$('recognitionReview').hidden=false;$('acceptRecognition').hidden=false;$('aiStatus').textContent=`Recognition returned a candidate. ${d.warning||'Confirm all values and terminals against the reference.'}`;reviewImage();}catch(e){$('aiStatus').textContent=e.message;}finally{$('recognizeBtn').disabled=!aiReady;$('recognizeBtn').textContent='Recognize circuit'}};$('acceptRecognition').onclick=()=>{try{importCandidate(JSON.parse($('recognizedJson').value));$('uploadDialog').close()}catch(e){toast(e.message)}};
$('spiceExport').onclick=()=>{try{download(spiceNetlist(circuit,config||settings()),'circuitflow.cir','text/plain')}catch(e){toast(e.message)}};$('spiceBtn').onclick=async()=>{if(editing||trans)return;const myRun=runId;$('spiceBtn').disabled=true;$('spiceBtn').textContent='Checking…';try{const r=await fetch('/api/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({circuit,options:config})}),d=await r.json();if(myRun!==runId)return;verificationNote=d.available?`${d.passed?'✓ ngspice agrees':'ngspice comparison differs'} · ${d.checked} values compared · maximum error ${fmt(d.maxError)}${d.missing?.length?` · missing ${d.missing.join(', ')}`:''}.`:`ngspice unavailable: ${d.reason||d.error||'No result.'}`;renderVerification();toast(verificationNote);}catch(e){verificationNote='ngspice request failed: '+e.message;renderVerification()}finally{$('spiceBtn').textContent='Run ngspice check';$('spiceBtn').disabled=editing||!!trans}};
modeControls();targets();if(circuit.components.length)runSolve(true);else enterEdit('node');checkServices();
