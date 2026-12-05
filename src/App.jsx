import {useEffect,useMemo,useRef,useState} from 'react'
import{forceSimulation,forceLink,forceManyBody,forceCenter,forceCollide}from'd3-force'
const api=(u,o)=>fetch(u,{credentials:'include',...o}).then(r=>r.ok?r.json():null)
const fh=n=>n>=1?`${n.toFixed(1)} ч`:`${Math.round(n*60)} мин`
const off=Math.round(-new Date().getTimezoneOffset()/60)
const local=a=>a.map((_,i)=>a[(i-off+24)%24])
const peak=a=>local(a).indexOf(Math.max(...local(a)))
const Bars=({a})=>{const l=local(a),m=Math.max(...l,1);return <div className="bars">{l.map((v,i)=><i key={i} title={`${i}:00 — ${v}`} style={{height:`${v/m*100}%`}}/>)}</div>}
const List=({items})=>items.map(([k,v])=><p key={k}>{k}<span>{v}</span></p>)
const cut=s=>s.length>12?s.slice(0,11)+'…':s
const av128=u=>(u||'').replace(/([?&])size=\d+/,'$1size=128')

// общий граф: SVG + d3-force. Расклад считается заранее (300 синхронных тиков), ноды статичны
export function Graph({g}){
  const[sel,setSel]=useState(null)
  // пан/зум «как карта»: свой viewBox поверх базового, колёсик/щипок — зум к курсору, драг — сдвиг
  const svgRef=useRef(null)
  const[vw,setVw]=useState(null)
  const drag=useRef(null)
  const{nodes,links,vb,silent}=useMemo(()=>{
    const ids=new Set(g.graph.n.map(n=>n.id))
    const used=new Set()
    for(const[a,b]of g.graph.e){if(ids.has(a)&&ids.has(b)){used.add(a);used.add(b)}}
    const maxN=Math.max(...g.graph.n.map(n=>n.n),1)
    const nodes=g.graph.n.filter(n=>used.has(n.id)).map((n,i)=>({id:n.id,name:n.name,avatar:n.avatar,
      r:14+Math.round(16*Math.sqrt(n.n/maxN)),x:Math.cos(i*2.4)*220,y:Math.sin(i*2.4)*220}))
    const links=g.graph.e.filter(([a,b])=>ids.has(a)&&ids.has(b)).map(([a,b,w])=>({source:a,target:b,w}))
    if(nodes.length){
      const sm=forceSimulation(nodes)
        .force('link',forceLink(links).id(n=>n.id).distance(130))
        .force('charge',forceManyBody().strength(-320))
        .force('center',forceCenter(0,0))
        .force('collide',forceCollide(n=>n.r+16))
        .stop()
      for(let i=0;i<300;i++)sm.tick()
    }
    const xs=nodes.map(n=>n.x),ys=nodes.map(n=>n.y)
    const x0=xs.length?Math.min(...xs)-60:-180,x1=xs.length?Math.max(...xs)+60:180
    const y0=ys.length?Math.min(...ys)-50:-180,y1=ys.length?Math.max(...ys)+55:180
    return{nodes,links,vb:xs.length?{x0,y0,w:x1-x0,h:y1-y0}:null,silent:g.graph.n.filter(n=>!used.has(n.id))}
  },[g])
  const maxW=Math.max(...links.map(l=>l.w),1)
  const nbr=useMemo(()=>{if(!sel)return null
    const s=new Set([sel])
    for(const l of links){if(l.source.id===sel)s.add(l.target.id);if(l.target.id===sel)s.add(l.source.id)}
    return s},[sel,links])
  if(!vb&&!silent.length)return null
  // все ноды без связей — только молчуны
  if(!vb)return <div className="mute">{silent.map(n=><img key={n.id} src={av128(n.avatar)} title={n.name}/>)}<span>молчуны</span></div>
  const s=nodes.find(n=>n.id===sel)
  const top=s?links.filter(l=>l.source.id===sel||l.target.id===sel).sort((a,b)=>b.w-a.w).slice(0,3)
    .map(l=>`${(l.source.id===sel?l.target:l.source).name} (${l.w})`):[]
  // зум колёсиком: wheel нужен non-passive, чтобы preventDefault не ронял прокрутку страницы
  useEffect(()=>{const el=svgRef.current;if(!el||!vb)return
    const wh=e=>{e.preventDefault();setVw(c=>{const b=c||vb,f=e.deltaY<0?0.85:1.18,w=Math.min(vb.w*2,Math.max(vb.w/6,b.w*f)),k=w/b.w
      // курсор в единицах viewBox через CTM — якорь зума под курсором даже при letterbox
      const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(el.getScreenCTM().inverse())
      return{x0:pt.x-(pt.x-b.x0)*k,y0:pt.y-(pt.y-b.y0)*k,w,h:b.h*k}})}
    el.addEventListener('wheel',wh,{passive:false})
    return()=>el.removeEventListener('wheel',wh)},[vb])
  // svg letterboxит viewBox (meet), поэтому экран px делим на масштаб из CTM — иначе скорость пана не равна скорости курсора.
  // масштаб берём один раз при нажатии: CTM включает текущий viewBox, и пересчёт на каждом move дал бы петлю обратной связи
  const pd=e=>{drag.current={x:e.clientX,y:e.clientY,s:svgRef.current.getScreenCTM().a,b:vw||vb,moved:false}}
  const pm=e=>{const d=drag.current;if(!d)return
    if(!d.moved&&Math.abs(e.clientX-d.x)+Math.abs(e.clientY-d.y)<5)return
    d.moved=true
    // захват только после порога: иначе он перенаправит pointerup и тап по ноде перестанет выбирать
    svgRef.current.setPointerCapture(e.pointerId)
    setVw({x0:d.b.x0-(e.clientX-d.x)/d.s,y0:d.b.y0-(e.clientY-d.y)/d.s,w:d.b.w,h:d.b.h})}
  return <>
    <svg ref={svgRef} className="graph gpan" viewBox={`${(vw||vb).x0} ${(vw||vb).y0} ${(vw||vb).w} ${(vw||vb).h}`}
      onPointerDown={pd} onPointerMove={pm} onPointerUp={()=>drag.current=null} onPointerCancel={()=>drag.current=null}
      onDoubleClick={()=>setVw(null)}>
      {links.map((l,i)=>{const t=l.w/maxW,on=sel&&(l.source.id===sel||l.target.id===sel)
        return <line key={i} className="elink" style={{animationDuration:`${2-1.5*t}s`}}
          strokeDasharray="7 5" x1={l.source.x} y1={l.source.y} x2={l.target.x} y2={l.target.y}
          stroke="#a78bfa" strokeWidth={1+2.5*t}
          opacity={sel?(on?Math.min(1,0.55+0.45*t):0.06):(0.2+0.5*t)}/>})}
      {nodes.map((n,i)=><g key={n.id} transform={`translate(${n.x},${n.y})`} opacity={nbr&&!nbr.has(n.id)?0.15:1}
        onPointerEnter={e=>e.pointerType==='mouse'&&setSel(n.id)}
        onPointerLeave={e=>e.pointerType==='mouse'&&setSel(null)}
        onPointerUp={e=>e.pointerType!=='mouse'&&!drag.current?.moved&&setSel(s=>s===n.id?null:n.id)}>
        <defs><clipPath id={`gc${i}`}><circle r={n.r}/></clipPath></defs>
        <circle r={n.r} fill="#5865f2"/>
        {n.avatar&&<image href={av128(n.avatar)} x={-n.r} y={-n.r} width={2*n.r} height={2*n.r} clipPath={`url(#gc${i})`} preserveAspectRatio="xMidYMid slice"/>}
        <circle r={n.r} fill="none" stroke={sel===n.id?'#a78bfa':'rgba(255,255,255,.4)'} strokeWidth={sel===n.id?2.5:1}/>
        <text className="glabel" y={n.r+15} textAnchor="middle">{cut(n.name)}</text>
      </g>)}
    </svg>
    <p className="ginfo">{s&&<><b>{s.name}</b> — связи: {top.join(', ')||'нет'}</>}</p>
    {silent.length>0&&<div className="mute">{silent.map(n=><img key={n.id} src={av128(n.avatar)} title={n.name}/>)}<span>молчуны</span></div>}
  </>
}

// «Твои 3 связи»: топ-3 рёбер, где участвует пользователь (в recap.json на узла ≤3 рёбер, уже отсортированы по weight)
export function Tri({u,g}){
  const map=new Map(g.graph.n.map(n=>[n.id,n]))
  const me=map.get(u.id)
  const mine=g.graph.e.filter(([a,b])=>a===u.id||b===u.id)
    .map(([a,b,w])=>({p:map.get(a===u.id?b:a),w})).filter(x=>x.p).sort((a,b)=>b.w-a.w).slice(0,3)
  if(!mine.length||!me)return null
  const maxW=Math.max(...mine.map(m=>m.w),1),W=360,H=330,cx=W/2,cy=170,R=112
  return <svg className="graph" viewBox={`0 0 ${W} ${H}`}>
    {mine.map((m,i)=>{const a=-Math.PI/2+i*2.094,x=cx+R*Math.cos(a),y=cy+R*Math.sin(a)
      return <g key={i}>
        <line x1={cx} y1={cy} x2={x} y2={y} stroke="#a78bfa" strokeWidth={1.5+4.5*m.w/maxW} opacity={0.35+0.5*m.w/maxW}/>
        <text className="gnum" x={(cx+x)/2} y={(cy+y)/2-8} textAnchor="middle">{m.w}</text>
        <defs><clipPath id={`tc${i}`}><circle r={30}/></clipPath></defs>
        <g transform={`translate(${x},${y})`}>
          <circle r={30} fill="#5865f2"/>
          {m.p.avatar&&<image href={av128(m.p.avatar)} x={-30} y={-30} width={60} height={60} clipPath={`url(#tc${i})`} preserveAspectRatio="xMidYMid slice"/>}
          <circle r={30} fill="none" stroke="rgba(255,255,255,.4)"/>
          <text className="glabel" y={48} textAnchor="middle">{cut(m.p.name)}</text>
        </g>
      </g>})}
    <g transform={`translate(${cx},${cy})`}>
      <defs><clipPath id="tcme"><circle r={44}/></clipPath></defs>
      <circle r={44} fill="#5865f2"/>
      {me.avatar&&<image href={av128(me.avatar)} x={-44} y={-44} width={88} height={88} clipPath="url(#tcme)" preserveAspectRatio="xMidYMid slice"/>}
      <circle r={44} fill="none" stroke="#a78bfa" strokeWidth={2}/>
      <text className="glabel" y={62} textAnchor="middle">{cut(u.name)} · ты</text>
    </g>
  </svg>
}

// одна карточка сообщения (та же, что на фоне 1-го слайда) — используется и там, и на 4-м слайде для best
function MsgCard({me,text,rx,att,cl,color,emoji,emojiImg,ts}){
  return <div className="bbg-msg">
    {me.avatar?<img className="bbg-av" src={av128(me.avatar)}/>:<i className="bbg-av"/>}
    <div className="bbg-body">
      <div className="bbg-head"><b className="bbg-nm">{me.name}</b>{ts&&<span className="bbg-ts">{new Date(ts).toLocaleDateString('ru',{day:'numeric',month:'long'})}</span>}</div>
      <div className="bbg-text" style={{'--cl':cl}}>{text}</div>
      {att?.length ? <div className="bbg-atts">{att.slice(0,2).map((a,j)=><a key={j} href={`/media/${a.id}`} target="_blank" rel="noreferrer"><img src={`/media/${a.id}`} alt={a.name} onError={e=>e.currentTarget.style.display='none'}/></a>)}</div> : null}
      <span className="bbg-rx">{emojiImg?<img className="bbg-rximg" src={emojiImg} alt={emoji} title={emoji} loading="lazy"/>:emoji||<i style={{background:['#f0b232','#5865f2','#3ba55d','#eb459e'][color%4]}}/>}{rx}</span>
    </div>
  </div>
}

// фон первого слайда: размытые скелетоны «сообщений» из u.top — текста нет вообще, только интрига.
// карточки выезжают из центра по кругу (золотой угол + джиттер от индекса, без random), анимация только transform/opacity
function BlurBg({top, me}){
  if(!top?.length)return null
  const n = top.length
  return <div className="blurbg">
    {top.map((t,i)=>{
      const a = (i*137.5 + ((i*7)%13-6)*1.5) * Math.PI/180 // золотой угол раскладывает равномерно при любом n
      const s = n > 1 ? 1.1 - 0.3*i/(n-1) : 1 // самое популярное крупнее
      const lines = t.len<=40?1:t.len<=120?2:t.len<=250?3:4
      const st = {'--dx':`calc(${Math.cos(a).toFixed(3)} * min(46vw,640px))`, '--dy':`calc(${Math.sin(a).toFixed(3)} * min(40vh,460px))`,
                  '--s':s, animationDelay:`${i*120}ms`}
      return <div className="bbg-card" key={i} style={st}>
        <div className="bbg-float" style={{'--dur':`${6+(i*37)%5}s`, '--del':`-${(i*1.9).toFixed(1)}s`}}>
          <MsgCard me={me} text={t.text} rx={t.rx} att={t.att} cl={lines} color={i+t.rx}/>
        </div>
      </div>
    })}
    <div className="bbg-veil"/>
  </div>
}

function slides({me:u,global:g}){
  const s=[]
  if(u?.n){
    s.push(<><h2>Твои сообщения</h2><div className="big">{u.n}</div><p>Ты #{u.rank} по активности на сервере</p><p>Вложений: {u.att} · упоминаний: {u.ment}</p></>)
    s.push(<><h2>Когда ты пишешь</h2><Bars a={u.hours}/><p>Пик — около {peak(u.hours)}:00 по твоему времени</p></>)
    s.push(<><h2>Твоё любимое</h2><div className="panel"><b>Каналы</b><List items={u.ch}/></div><div className="panel"><b>Слова</b><List items={u.w}/></div></>)
    s.push(<><h2>Общение</h2>{u.rp[0]&&<p>Чаще всего отвечаешь: <b>{u.rp[0][0]}</b> ({u.rp[0][1]})</p>}<p>Ответов тебе: {u.repl_in}</p><p>Реакций получено: {u.rx_in} · поставлено: {u.rx_out}</p>{u.best&&<div className="bestcard"><MsgCard me={u} text={u.best.text||'вложение'} rx={u.best.rx} att={u.best.attachments} cl={8} color={0} emoji={u.best.emoji} emojiImg={u.best.emojiImg} ts={u.best.ts}/><small>{u.best.ch}</small></div>}{u.best&&<a className="btn" href={u.best.link} target="_blank" rel="noreferrer">Посмотреть</a>}</>)
  }
  if(u?.voice)s.push(<><h2>Голосовые каналы</h2><div className="big">{fh(u.voice.h)}</div><p>Место #{u.voice.rank} · сессий: {u.voice.sessions}</p>{u.voice.top&&<p>Чаще всего: {u.voice.top}</p>}</>)
  if(!s.length)s.push(<><h2>Тебя нет в статистике</h2><p>За этот период от тебя нет данных. Посмотрим на сервер.</p></>)
  s.push(<><h2>Сервер в цифрах</h2><div className="big">{g.n}</div><p>сообщений от {g.members} человек · реакций: {g.rx}</p><p>В голосовых: {fh(g.voice.h)} · пик онлайна: {g.voice.peak}</p></>)
  s.push(<><h2>Топ болтунов</h2>{g.top.map((t,i)=><p key={i}>{i+1}. <img src={t.avatar}/> {t.name}<span>{t.n}</span></p>)}{g.voice.top.length>0&&<><p>В войсе</p>{g.voice.top.map(t=><p key={t.name}>{t.name}<span>{fh(t.h)}</span></p>)}</>}</>)
  s.push(<><h2>Когда оживает сервер</h2><Bars a={g.hours}/><p>Пик — около {peak(g.hours)}:00</p><List items={g.ch}/></>)
  if(g.graph&&u?.n&&g.graph.e.some(([a,b])=>a===u.id||b===u.id))
    s.push(<><h2>Твои 3 связи</h2><p>С кем вы чаще всего отвечаете друг другу (число на линии — ответы)</p><Tri u={u} g={g}/></>)
  if(g.graph)s.push(<><h2>Кто с кем</h2><p>Ноды — участники, чем толще линия, тем чаще отвечают друг другу. Коснись ноды — подсветятся её связи. Перетаскивай и приближай, как карту (двойной клик — сброс)</p><Graph g={g}/></>)
  s.push(<><h2>Слова сервера</h2><List items={g.w}/><p>Спасибо, что ты здесь 💜</p></>)
  return s
}

export default function App(){
  const[me,setMe]=useState(undefined),[r,setR]=useState(null),[i,setI]=useState(0)
  const q=new URLSearchParams(location.search),err=q.get('error'),as=q.get('as')
  useEffect(()=>{api('/api/me').then(setMe)},[])
  // стрелки клавиатуры листают слайды, как кнопки ←/→
  const ns=r?slides(r).length:0
  useEffect(()=>{if(!ns)return
    const kd=e=>{if(e.key==='ArrowLeft')setI(x=>Math.max(0,x-1));else if(e.key==='ArrowRight')setI(x=>Math.min(ns-1,x+1))}
    window.addEventListener('keydown',kd)
    return()=>window.removeEventListener('keydown',kd)},[ns])
  const start=()=>api(as?'/api/recap?as='+as:'/api/recap').then(d=>{setR(d);setI(0)})
  const out=()=>api('/auth/logout',{method:'POST'}).then(()=>{setMe(null);setR(null)})
  let body
  if(me===undefined)body=<p>Загрузка…</p>
  else if(!me)body=<><h1>Рекап сервера</h1>{err&&<p className="err">{err==='not_member'?'Этот сайт только для участников сервера.':'Не удалось войти, попробуй ещё раз.'}</p>}<a className="btn" href="/auth/login">Войти через Discord</a></>
  else if(!r)body=<><h1>Привет, {me.name}!</h1><button onClick={start}>Получить рекап</button><button className="link" onClick={out}>Выйти</button></>
  else{const s=slides(r);body=<>{i===0&&r.me?.top&&<BlurBg top={r.me.top} me={r.me}/>}<div className="slide" key={i}>{s[i]}</div><div className="nav"><button disabled={!i} onClick={()=>setI(i-1)}>←</button><span>{i+1}/{s.length}</span>{i<s.length-1?<button onClick={()=>setI(i+1)}>→</button>:<button onClick={()=>setR(null)}>В начало</button>}</div></>}
  return <main>{as&&<p className="as">🔎 тест-режим: {as}</p>}{body}</main>
}
