import {useEffect,useMemo,useRef,useState,cloneElement} from 'react'
import{forceSimulation,forceLink,forceManyBody,forceCollide,forceX,forceY}from'd3-force'
const api=(u,o)=>fetch(u,{credentials:'include',...o}).then(r=>r.ok?r.json():null)
// единый формат чисел на всём сайте: 14 140,5 (группировка + запятая в дроби через ru-RU)
const ru=(n,d=0)=>n.toLocaleString('ru-RU',{minimumFractionDigits:d,maximumFractionDigits:d})
const fh=n=>n>=1?`${ru(n,1)} ч`:`${Math.round(n*60)} мин`
const hh=i=>String(i).padStart(2,'0')
const msgWord=n=>n%10===1&&n%100!==1?'сообщение':'сообщений'
// счётчик: число «набегает» от 0 (~0.9s, ease-out). При prefers-reduced-motion — сразу готовое
function useCount(n){
  const[v,setV]=useState(n)
  useEffect(()=>{if(!n||matchMedia('(prefers-reduced-motion:reduce)').matches)return
    let raf,t0
    const step=t=>{t0??=t;const p=Math.min((t-t0)/900,1)
      setV(n*(1-Math.pow(1-p,3)))
      if(p<1)raf=requestAnimationFrame(step)}
    raf=requestAnimationFrame(step)
    return()=>cancelAnimationFrame(raf)},[n])
  return v
}
// fmt — своя функция формата (напр. fh для «12.3 ч»), dec — знаков после запятой
const BigNum=({n,fmt,dec})=>{const v=useCount(n)
  return <>{fmt?fmt(v):dec!=null?ru(v,dec):ru(Math.round(v))}</>}
// общий график по часам, время — UTC как есть
function HoursChart({a}){
  const h=a
  const mx=Math.max(...h) // все нули → mx=0, график жив, пика нет
  const pk=mx>0?h.indexOf(mx):-1
  const[sel,setSel]=useState(null)
  const cur=sel??pk
  return <>
    <div className="hchart">
      {pk>=0&&<span className="hpeak" style={{left:`${(pk+0.5)/24*100}%`,transform:pk<=2?'translateX(0)':pk>=21?'translateX(-100%)':'translateX(-50%)'}}>{hh(pk)}:00 · {mx}</span>}
      {h.map((v,i)=><div className="hcol" key={i} onPointerEnter={e=>e.pointerType==='mouse'&&setSel(i)} onPointerLeave={e=>e.pointerType==='mouse'&&setSel(null)} onClick={()=>setSel(i)}><i className={i===pk?'pk':''} style={{height:`${v/Math.max(mx,1)*100}%`,'--i':i}}/></div>)}
    </div>
    <div className="haxis">{[0,6,12,18,24].map(t=><span key={t} style={t===0?{left:0,transform:'translateX(0)'}:t===24?{left:'100%',transform:'translateX(-100%)'}:{left:`${t/24*100}%`}}><i/>{t}</span>)}</div>
    <p className="hread">{cur==null?'нет сообщений':<>{hh(cur)}:00 — {h[cur]} {msgWord(h[cur])}</>}</p>
    <p className="hzone">UTC</p>
  </>
}
const List=({items})=>items.map(([k,v])=><p key={k} className="row">{k}<span>{v}</span></p>)
// «Сервер в цифрах»: активность по месяцам/неделям, текст и войс — раздельно (свой заголовок, своё число, свой график).
// Селектор частотности один на оба; при переключении чарты перемонтируются (key) и столбцы «раскладываются» заново
// grow-up-анимацией: месяцы — крупнее, недели — мельче. Наведение синхронизирует период на обоих графиках
function PeriodChart({series,period,totals}){
  const[per,setPer]=useState('m')
  const[sel,setSel]=useState(null)
  const rows=series?.[per]||[]
  if(!rows.length)return null
  const mxN=Math.max(...rows.map(r=>r.n),1),mxH=Math.max(...rows.map(r=>r.h),.1)
  const cur=sel!=null?rows[sel]:null
  // итог — из данных (не сумма округлённых столбцов), сумма столбцов — только фолбэк
  const H=totals?.h??rows.reduce((a,r)=>a+r.h,0)
  // бакет «неполный», если period.to (последнее сообщение) попал внутрь него: конец месяца — 1-е число след. месяца, конец недели — пн+7д
  const to=period?.to?new Date(period.to):null
  const part=k=>{if(!to)return false
    const end=per==='m'?new Date(Date.UTC(+k.slice(0,4),+k.slice(5,7),1)):new Date(Date.UTC(+k.slice(0,4),+k.slice(5,7)-1,+k.slice(8,10)+7))
    return to<end}
  // сброс выделения — при уходе с графика ЦЕЛИКОМ, а не с каждого столбика (иначе текст мелькает при ведении курсора вдоль)
  const chart=(val,mx)=>(<div className="hchart pch" key={per} onPointerLeave={e=>e.pointerType==='mouse'&&setSel(null)}>
    {rows.map((r,i)=><div className="hcol" key={r.k} onPointerEnter={e=>e.pointerType==='mouse'&&setSel(i)} onClick={()=>setSel(i)}>
      <i className={(i===sel?'pk':'')+(part(r.k)?' part':'')} style={{height:`${val(r)/mx*100}%`,'--i':i}}/>
    </div>)}
  </div>)
  const partTag=cur&&part(cur.k)?' · неполный':''
  return <>
    <div className="pnav">
      {[['m','месяцы'],['w','недели']].map(([k,t])=><button key={k} className={per===k?'on':''} onClick={()=>{setPer(k);setSel(null)}}>{t}</button>)}
    </div>
    <div className="pblocks">
      <div>
        <p className="plabel">текст</p>
        {chart(r=>r.n,mxN)}
        <p className="hread">{cur&&<span key={cur.k} className="hfade">{cur.label} — {ru(cur.n)} {msgWord(cur.n)}{partTag}</span>}</p>
      </div>
      <div>
        <p className="plabel">войс</p>
        <div className="big pbig"><BigNum n={H} fmt={fh}/></div>
        <p className="psub">суммарных часов в войсе · ≈ {ru(Math.round(H/24))} суток</p>
        <div className="hchart pch pcv" key={'v'+per} onPointerLeave={e=>e.pointerType==='mouse'&&setSel(null)}>
          {rows.map((r,i)=><div className="hcol" key={r.k} onPointerEnter={e=>e.pointerType==='mouse'&&setSel(i)} onClick={()=>setSel(i)}>
            <i className={(i===sel?'pk':'')+(part(r.k)?' part':'')} style={{height:`${r.h/mxH*100}%`,'--i':i}}/>
          </div>)}
        </div>
        <p className="hread">{cur&&<span key={'v'+cur.k} className="hfade">{cur.label} — {fh(cur.h)} в войсе{partTag}</span>}</p>
      </div>
    </div>
  </>
}
// «Твоё любимое»: топ-3, первая строка крупнее с розовым числом; clip — обрезать длинные слова
const FavCol=({label,items,clip})=>{
  const rows=(items||[]).slice(0,5)
  return <div className="favcol"><p className="lbl">{label}</p>
    {rows.map(([k,v],i)=><p key={k} className={'row'+(i===0?' fav-big':'')}>
      <b>{clip&&k.length>14?k.slice(0,14)+'…':k}</b><span>{ru(v)}</span></p>)}
  </div>
}
const cut=s=>s.length>12?s.slice(0,11)+'…':s
function Av({src,n=28,title}){
  const[bad,setBad]=useState(false)
  return !src||bad ? <i className="avq" title={title} style={{width:n,height:n}}/> :
    <img className="av" src={src} title={title} alt="" width={n} height={n} onError={()=>setBad(true)}/>
}
function UserChip({user,extra}){
  return <span className="chip"><Av src={user?.avatar} n={18} title={user?.name}/>{user?.name}{extra!=null&&<b>{extra}</b>}</span>
}
import {SITE_TITLE, YEAR, TOP_LEFT} from './site.js'
const GUILD=SITE_TITLE
const dmy=ts=>new Date(ts).toLocaleDateString('ru',{day:'numeric',month:'2-digit'})
// каркас слайда: сверху фикс-шапка с мета-строкой; нижняя рамка с номером — часть каждого слайда (в .sec), едет вместе с ним
function Frame({period,scrollRef,children}){
  return <div className="frame">
    <header className="f-top"><span>{TOP_LEFT}</span><span>{period}</span></header>
    <div className="f-body" ref={scrollRef}>{children}</div>
  </div>
}

// экраны входа и приветствия: тот же каркас, что у слайдов (линии сверху/снизу, имя сайта в шапке)
function Gate({error,me,children}){
  return <div className="gate">
    <header className="f-top"><span>{TOP_LEFT}</span></header>
    <div className="gate-mid">
      <div className="gate-in">{children}</div>
      <i className="gate-block" aria-hidden="true"/>
    </div>
    <footer className="f-bot"><span/></footer>
  </div>
}
// молчуны — список в стиле «топ болтунов» (тrow/rk), по убыванию сообщений
function MuteList({silent}){
  return <details className="mute-d"><summary>Без связей · {silent.length}</summary>
    {silent.map((n,i)=><p className="trow" key={n.id}><b className="rk">{String(i+1).padStart(2,'0')}</b><Av src={n.avatar} title={n.name}/>{n.name}<span>{ru(n.n)}</span></p>)}
  </details>
}
const ERR={not_member:'Только для участников сервера',state:'Не вышло войти — попробуй ещё раз',auth:'Не вышло войти — попробуй ещё раз'}

// общий граф: SVG + d3-force. Расклад считается заранее (300 синхронных тиков), ноды статичны
export function Graph({g,me}){
  const[sel,setSel]=useState(null)
  // на узких экранах svg ужимается сильнее всего — размеры в user-units увеличиваем, иначе на 375px аватар/подпись мельчают нужного px-минимума
  const small=typeof matchMedia!=='undefined'&&matchMedia('(max-width:760px)').matches
  // радиус отрисовки (на мобиле крупнее) и зона нажатия ≥40px на экране
  const R=n=>small?Math.max(n.r*2,42):n.r
  const HR=n=>small?Math.max(R(n),54):Math.max(n.r,26)
  // пан/зум «как карта»: свой viewBox поверх базового, колёсик/щипок — зум к курсору, драг — сдвиг
  const svgRef=useRef(null)
  const[vw,stVw]=useState(null)
  // ref-зеркало viewBox: wheel-обработчик — замыкание в effect, обновления state он не видит
  const vwR=useRef(null)
  const setVw=v=>{const nv=typeof v==='function'?v(vwR.current):v;vwR.current=nv;stVw(nv)}
  const drag=useRef(null)
  const{nodes,links,vb,silent}=useMemo(()=>{
    const ids=new Set(g.graph.n.map(n=>n.id))
    // рисуем и считаем «участником» только рёбра с весом >1: у узла с одними weight-1 нет видимых связей — он молчун
    const vis=g.graph.e.filter(([a,b,w])=>ids.has(a)&&ids.has(b)&&w>1)
    const used=new Set(vis.flatMap(([a,b])=>[a,b]))
    const maxN=Math.max(...g.graph.n.map(n=>n.n),1),maxW=Math.max(...vis.map(([,,w])=>w),1)
    // размеры в user-units подобраны под px-минимумы (аватар ≥32px, подпись ≥12px, тап ≥40px) на масштабе ~0.94 на 1440 и ~0.4 на 375
    const nodes=g.graph.n.filter(n=>used.has(n.id)).map(n=>({id:n.id,name:n.name,avatar:n.avatar,
      r:20+14*Math.round(Math.sqrt(n.n/maxN)),
      // половина ширины подписи по её реальной длине (cut обрывает на 12) — collide по бОльшей стороне, чтобы ники не наезжали
      hw:Math.min(cut(n.name).length,12)*(small?8.3:4.7)}))
    // пересечение отрезков строго внутри: рёбра с общей нодой пересечением не считаем
    const cross=(a,b,c,d)=>{const o=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x)
      return o(a,b,c)*o(a,b,d)<0&&o(c,d,a)*o(c,d,b)<0}
    // 8 детерминированных стартов (угол + LCG-джиттер от ID), у каждого 300 тиков;
    // берём раскладку с минимумом пересечений рёбер. Сам d3-force в 3.x тоже джиттерит своим lcg, без Math.random
    let best
    for(let k=0;k<8;k++){
      let s=(k+1)*2654435761>>>0
      const rnd=()=>(s=(s*1664525+1013904223)>>>0)/4294967296
      const ns=nodes.map((n,i)=>{const a=i*2.4+k*Math.PI/4,rad=170+rnd()*150
        return{...n,x:Math.cos(a)*rad,y:Math.sin(a)*rad}})
      const ls=vis.map(([a,b,w])=>({source:a,target:b,w}))
      const sm=forceSimulation(ns)
        .force('link',forceLink(ls).id(n=>n.id).distance(l=>50+10*Math.sqrt(l.w/maxW)).strength(0.35))
        .force('charge',forceManyBody().strength(-400).distanceMax(1000))
        .force('x',forceX(0).strength(0.07))
        .force('y',forceY(0).strength(0.08))
        .force('collide',forceCollide(n=>Math.max(R(n),n.hw)+6))
        .stop()
      for(let i=0;i<300;i++)sm.tick()
      let c=0
      for(let i=0;i<ls.length;i++)for(let j=i+1;j<ls.length;j++){const A=ls[i],B=ls[j]
        if(A.source.id===B.source.id||A.source.id===B.target.id||A.target.id===B.source.id||A.target.id===B.target.id)continue
        if(cross(A.source,A.target,B.source,B.target))c++}
      if(!best||c<best.c)best={c,nodes:ns,links:ls}
    }
    const{nodes:ns,links:ls}=best
    const xs=ns.map(n=>n.x),ys=ns.map(n=>n.y)
    const x0=xs.length?Math.min(...xs)-(small?100:75):-180,x1=xs.length?Math.max(...xs)+(small?100:75):180
    const y0=ys.length?Math.min(...ys)-(small?85:60):-180,y1=ys.length?Math.max(...ys)+(small?150:75):180
    return{nodes:ns,links:ls,vb:xs.length?{x0,y0,w:x1-x0,h:y1-y0}:null,silent:g.graph.n.filter(n=>!used.has(n.id)).sort((a,b)=>b.n-a.n)}
  },[g])
  const maxW=Math.max(...links.map(l=>l.w),1)
  const nbr=useMemo(()=>{if(!sel)return null
    const s=new Set([sel])
    for(const l of links){if(l.source.id===sel)s.add(l.target.id);if(l.target.id===sel)s.add(l.source.id)}
    return s},[sel,links])
  if(!vb&&!silent.length)return null
  // все ноды без связей — только молчуны
  if(!vb)return <MuteList silent={silent}/>
  const s=nodes.find(n=>n.id===sel)
  const top=s?links.filter(l=>l.source.id===sel||l.target.id===sel).sort((a,b)=>b.w-a.w).slice(0,3)
    .map(l=>({...((l.source.id===sel?l.target:l.source)),w:l.w})):[]
  // зум колёсиком: wheel нужен non-passive, чтобы preventDefault не ронял прокрутку страницы
  useEffect(()=>{const el=svgRef.current;if(!el||!vb)return
    const wh=e=>{const b=vwR.current||vb,f=e.deltaY<0?0.85:1.18,w=Math.min(vb.w,Math.max(vb.w/6,b.w*f))
      // дальше дефолта не отдаляем, на пределе зума — отдаём колесо странице: иначе слайд нельзя проскроллить мимо
      if(Math.abs(w-b.w)<.5)return
      e.preventDefault()
      const k=w/b.w
      // курсор в единицах viewBox через CTM — якорь зума под курсором даже при letterbox
      const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(el.getScreenCTM().inverse())
      setVw({x0:pt.x-(pt.x-b.x0)*k,y0:pt.y-(pt.y-b.y0)*k,w,h:b.h*k})}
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
      {links.map((l,i)=>{const t=l.w/maxW,mine=!sel&&me?.id&&(l.source.id===me.id||l.target.id===me.id),on=sel&&(l.source.id===sel||l.target.id===sel)
        return <line key={i} className="elink" style={{animationDuration:`${2-1.5*t}s`}}
          strokeDasharray="7 5" x1={l.source.x} y1={l.source.y} x2={l.target.x} y2={l.target.y}
          stroke={mine?'var(--accent)':'var(--fg)'} strokeWidth={1+2.5*t+(mine?0.5:0)}
          opacity={sel?(on?Math.min(1,0.55+0.45*t):0.06):(mine?0.9:0.2+0.5*t)}/>})}
      {nodes.map((n,i)=><g key={n.id} transform={`translate(${n.x},${n.y})`} opacity={nbr&&!nbr.has(n.id)?0.15:1}
        onPointerEnter={e=>e.pointerType==='mouse'&&setSel(n.id)}
        onPointerLeave={e=>e.pointerType==='mouse'&&setSel(null)}
        onPointerUp={e=>e.pointerType!=='mouse'&&!drag.current?.moved&&setSel(s=>s===n.id?null:n.id)}>
        <defs><clipPath id={`gc${i}`}><circle r={R(n)}/></clipPath></defs>
        <circle r={HR(n)} fill="transparent" stroke="none"/>
        <image href={n.avatar} x={-R(n)} y={-R(n)} width={2*R(n)} height={2*R(n)} clipPath={`url(#gc${i})`} preserveAspectRatio="xMidYMid slice"/>
        <circle r={R(n)} fill="none" stroke={sel===n.id||(!sel&&n.id===me?.id)?'var(--accent)':'var(--line)'} strokeWidth={(sel===n.id||(!sel&&n.id===me?.id))?2.5:1}/>
        <text className="glabel" y={R(n)+(small?36:17)} textAnchor="middle">{cut(n.name)}</text>
      </g>)}
    </svg>
    <p className="ginfo">{s&&<><UserChip user={s}/>&ensp;связи:&ensp;{top.length?top.map(o=><UserChip key={o.id} user={o} extra={o.w}/>):'нет'}</>}</p>
    {silent.length>0&&<MuteList silent={silent}/>}
  </>
}

// «Твои 3 связи»: топ-3 рёбер, где участвует пользователь (в recap.json на узла ≤3 рёбер, уже отсортированы по weight)
export function Tri({u,g}){
  const map=new Map(g.graph.n.map(n=>[n.id,n]))
  const me=map.get(u.id)
  const mine=g.graph.e.filter(([a,b])=>a===u.id||b===u.id)
    .map(([a,b,w])=>({p:map.get(a===u.id?b:a),w})).filter(x=>x.p).sort((a,b)=>b.w-a.w).slice(0,3)
  if(!mine.length||!me)return null
  const maxW=Math.max(...mine.map(m=>m.w),1)
  return <div className="tri">
    <div className="tri-me"><Av src={me.avatar} n={84}/><b>{cut(u.name)}</b><small>ты</small></div>
    <div className="tri-list">
      {mine.map((m,i)=><div className="tri-row" key={i}>
        <UserChip user={m.p}/>
        <div className="tri-bar"><i style={{width:`${Math.max(6,m.w/maxW*100)}%`,background:i===0?'var(--accent)':'var(--fg)','--i':i}}/></div>
        <span className="tri-num">{m.w}</span>
      </div>)}
    </div>
  </div>
}

// одна карточка сообщения (та же, что на фоне 1-го слайда) — используется и там, и на 4-м слайде для best
function MsgCard({me,text,rx,att,cl,color,reactions,emoji,emojiImg,ts,ch,lg}){
  return <div className={lg?'bbg-msg bbg-msg--lg':'bbg-msg'}>
    <Av src={me.avatar} n={40}/>
    <div className="bbg-body">
      <div className="bbg-head"><b className="bbg-nm">{me.name}</b>{ts&&<span className="bbg-ts">{ts&&new Date(ts).toLocaleDateString('ru',{day:'numeric',month:'long'})}</span>}{ch&&<span className="bbg-ch">{ch}</span>}</div>
      <div className="bbg-text" style={{'--cl':cl}}>{text}</div>
      {att?.length ? <div className="bbg-atts">{att.slice(0,2).map((a,j)=><a key={j} href={`/media/${a.id}`} target="_blank" rel="noreferrer"><img src={`/media/${a.id}`} alt={a.name} onError={e=>e.currentTarget.style.display='none'}/></a>)}</div> : null}
      {(reactions?.length||emoji)?<span className="bbg-rx">{(reactions?.length?reactions:[{emoji,emojiImg,count:1}]).map((r,j)=><span className="bbg-rxi" key={j}>{r.emojiImg?<img className="bbg-rximg" src={r.emojiImg} alt={r.emoji} title={r.emoji} loading="lazy"/>:r.emoji||<i/>}{r.count}</span>)}</span>:<i className="bbg-rxdot" style={{background:['#f0b232','#5865f2','#3ba55d','#eb459e'][color%4]}}/>}
    </div>
  </div>
}

// фон, привязанный к слайду: размытые скелетоны «сообщений» из u.top — текста нет вообще, только интрига.
// слой фикс (не ездит за окном), но раскладка перестраивается под каждый слайд — переключение видно по фону.
// карточки выезжают из центра по кругу (золотой угол + джиттер от индекса, без random), анимация только transform/opacity
function BlurBg({top, me, slide}){
  if(!top?.length)return null
  const n = top.length
  return <div className="blurbg">
    {top.map((t,i)=>{
      const a = (i*137.5 + slide*97 + ((i*7)%13-6)*1.5) * Math.PI/180 // золотой угол раскладывает равномерно при любом n, поворот на слайд
      const s = n > 1 ? 1.1 - 0.3*i/(n-1) : 1 // самое популярное крупнее
      const lines = t.len<=40?1:t.len<=120?2:t.len<=250?3:4
      const st = {'--dx':`calc(${Math.cos(a).toFixed(3)} * min(46vw,640px))`, '--dy':`calc(${Math.sin(a).toFixed(3)} * min(40vh,460px))`,
                  '--s':s, animationDelay:`${i*120}ms`}
      return <div className="bbg-card" key={`${slide}:${i}`} style={st}>
        <div className="bbg-float" style={{'--dur':`${6+(i*37)%5}s`, '--del':`-${(i*1.9).toFixed(1)}s`}}>
          <MsgCard me={me} text={t.text} rx={t.rx} reactions={t.reactions} att={t.att} cl={lines} color={i+t.rx}/>
        </div>
      </div>
    })}
    <div className="bbg-veil"/>
  </div>
}

const MONTHS=['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь']
// «События года»: пин-секция — вертикальный скролл гонит таймлайн янв→дек вбок.
// Высота секции = вьюпорт + горизонтальный оверфлоу трека (считаем сами), внутри — липкая пин-шапка
function EventsSec({events,scrollRef,num,total}){
  const secRef=useRef(null),pinRef=useRef(null),trackRef=useRef(null),progRef=useRef(null)
  // раскидываем события по месяцам; год — самый частый среди событий, иначе год сайта
  const{months,year}=useMemo(()=>{
    const ys={}
    for(const e of events||[])if(e?.date)ys[e.date.slice(0,4)]=(ys[e.date.slice(0,4)]||0)+1
    const year=Object.entries(ys).sort((a,b)=>b[1]-a[1])[0]?.[0]||String(YEAR)
    const months=Array.from({length:12},()=>[])
    for(const e of events||[]){const m=+(e?.date?.slice(5,7)||0)-1
      if(e?.date?.startsWith(year)&&m>=0&&m<12)months[m].push(e)}
    for(const l of months)l.sort((a,b)=>a.date.localeCompare(b.date))
    return{months,year}
  },[events])
  useEffect(()=>{
    const el=scrollRef.current,sec=secRef.current
    if(!el||!sec)return
    let raf=0
    const ov=()=>Math.max(0,(trackRef.current?.scrollWidth||0)-el.clientWidth)
    const upd=()=>{raf=0
      const sr=el.getBoundingClientRect(),r=sec.getBoundingClientRect(),span=r.height-el.clientHeight
      const p=span>0?Math.min(1,Math.max(0,(sr.top-r.top)/span)):0
      if(trackRef.current)trackRef.current.style.transform=`translateX(${(-ov()*p).toFixed(1)}px)`
      if(progRef.current)progRef.current.style.width=`${(p*100).toFixed(1)}%`}
    const fit=()=>{const vh=el.clientHeight
      if(pinRef.current)pinRef.current.style.height=vh+'px'
      sec.style.height=(vh+ov())+'px'
      upd()}
    const onScroll=()=>{if(!raf)raf=requestAnimationFrame(upd)}
    fit()
    const ro=new ResizeObserver(fit)
    ro.observe(el);ro.observe(trackRef.current)
    el.addEventListener('scroll',onScroll,{passive:true})
    window.addEventListener('resize',onScroll)
    return()=>{ro.disconnect();el.removeEventListener('scroll',onScroll);window.removeEventListener('resize',onScroll);cancelAnimationFrame(raf)}
  },[months,scrollRef])
  return <section className="ev-sec" ref={secRef}>
    <div className="ev-pin" ref={pinRef}>
      <header className="ev-t"><h2>События года</h2><span>{year}</span></header>
      <div className="ev-track" ref={trackRef}>
        {months.map((evs,m)=><div className="ev-month" key={m}>
          <h3 className="ev-mh">{MONTHS[m]}</h3>
          <div className="ev-evs">
            {evs.length?evs.map((e,j)=><article className="ev-ev" key={j}>
              <time dateTime={e.date}>{e.date.slice(8,10)}.{e.date.slice(5,7)}</time>
              <b>{e.title}</b>
              {e.text&&<p>{e.text}</p>}
            </article>):<div className="ev-ev ev-empty">—</div>}
          </div>
        </div>)}
      </div>
      <div className="ev-prog"><i ref={progRef}/></div>
      <p className="ev-hint">скролл вниз — год едет вбок</p>
      <footer className="f-bot"><span className="f-num">{hh(num)} / {hh(total)}</span></footer>
    </div>
  </section>
}

function slides({me:u,global:g},go,ev,scrollRef){
  go=go||{out:()=>{}}
  const s=[]
  if(u?.n){
    s.push(<div className="s1">
      <i className="s1-block" aria-hidden="true"/>
      <div className="s1-main">
        <div className="s1-num"><BigNum n={u.n}/></div>
        <div className="s1-sub">сообщений<br/>за этот год</div>
      </div>
      <div className="s1-facts">
        <span><b>#{u.rank}</b> по активности</span>
        <span><b>{u.att}</b> вложений · <b>{u.ment}</b> упоминаний</span>
        {u.first_ts&&<span>первое сообщение — <b>{new Date(u.first_ts).toLocaleString('ru',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</b></span>}
      </div>
    </div>)
    s.push(<div className="hslide"><h2 className="hours-h">Твои<br/>активные часы</h2><div className="hbody">
      <HoursChart a={u.hours}/>
      <div className="facts"><span>активных часов: <b>{u.hours.filter(Boolean).length}</b> из 24</span>{u.first_ts&&<span>первое сообщение: <b>{new Date(u.first_ts).toLocaleString('ru',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})}</b></span>}</div>
    </div></div>)
    s.push(<div className="hslide"><h2>Твои<br/>каналы</h2><div className="hbody two">
      <FavCol label="Каналы" items={u.ch}/>
      <FavCol label="Слова" items={u.w} clip/>
    </div></div>)
    s.push(<div className="hslide chat"><div className="chat-l"><h2>Общение</h2>
      <div className="facts"><span>{u.rp[0]?<>чаще всего отвечаешь: {u.rp_u?.name?<UserChip user={u.rp_u} extra={u.rp[0][1]}/>:<b>{u.rp[0][0]} · {u.rp[0][1]}</b>}</>:<>ни на кого не отвечал</>}</span><span>ответов тебе: <b>{u.repl_in}</b></span><span>реакций получено: <b>{u.rx_in}</b> · поставлено: <b>{u.rx_out}</b></span></div>
      </div><div className="hbody">
      {u.best&&<div className="bestcard"><p className="besttitle">Самое популярное сообщение</p><div className="bestrow"><MsgCard me={u} text={u.best.text||'вложение'} rx={u.best.rx} reactions={u.best.reactions} att={u.best.attachments} cl={8} color={0} ts={u.best.ts} ch={u.best.ch} lg/>{u.best.link&&<a className="btn bestbtn" href={u.best.link} target="_blank" rel="noreferrer">Посмотреть</a>}</div></div>}
    </div></div>)
  }
  if(u?.voice)s.push(<div className="hslide"><h2 className="hours-h">Твоя<br/>активность<br/>в войсах</h2><div className="hbody">
    <div className="big"><BigNum n={u.voice.h} fmt={fh}/></div>
    <div className="facts"><span>место <b>#{u.voice.rank}</b></span><span>сессий: <b>{u.voice.sessions}</b></span>{u.voice.top&&<span>любимый войс: <b>{u.voice.top}</b></span>}</div>
  </div></div>)
  if(!s.length)s.push(<div className="hslide"><h2>Тебя нет в<br/>статистике</h2><div className="hbody"><p>За этот период от тебя нет данных. Посмотрим на сервер.</p></div></div>)
  s.push(<div className="hslide"><h2>Сервер в<br/>цифрах</h2><div className="hbody">
    <div className="big"><BigNum n={g.n}/></div>
    <div className="facts"><span>от <b>{g.members}</b> человек · реакций: <b>{ru(g.rx)}</b></span></div>
    <PeriodChart series={g.series} period={g.period} totals={{h:g.voice.h}}/>
  </div></div>)
  s.push(<EventsSec key="ev" events={ev} scrollRef={scrollRef}/>)
  s.push(<div className="hslide"><h2>Топ<br/>чаттеров</h2><div className="hbody">
    {g.top.map((t,i)=><p className="trow" key={i}><b className="rk">{String(i+1).padStart(2,'0')}</b><Av src={t.avatar} title={t.name}/>{t.name}<span>{ru(t.n)}</span></p>)}
    {g.voice.top.length>0&&<><p className="lbl">В войсе</p>{g.voice.top.map((t,i)=><p className="trow" key={t.name}><b className="rk">{String(i+1).padStart(2,'0')}</b><Av src={t.avatar} title={t.name}/>{t.name}<span>{fh(t.h)}</span></p>)}</>}
  </div></div>)
  s.push(<div className="hslide"><h2>Когда оживает<br/>сервер</h2><div className="hbody">
    <HoursChart a={g.hours}/>
    <List items={g.ch}/>
  </div></div>)
  if(g.graph&&u?.n&&g.graph.e.some(([a,b])=>a===u.id||b===u.id))
    s.push(<div className="hslide"><h2>Твои<br/>связи</h2><div className="hbody">
      <Tri u={u} g={g}/>
    </div></div>)
  if(g.graph)s.push(<div className="hslide graphslide"><h2>Карта связей</h2><div className="hbody">
    <Graph g={g} me={u}/>
  </div></div>)
  s.push(<div className="hslide"><h2>Слова<br/>сервера</h2><div className="hbody">
    <List items={g.w}/>
  </div></div>)
  s.push(<div className="hslide thanks"><h2 className="thanks-h">Спасибо,<br/>что ты здесь</h2>
    <div className="thanks-nums">
      <div><b><BigNum n={g.n}/></b><small>сообщений</small></div>
      <div><b><BigNum n={g.members}/></b><small>человек</small></div>
      <div><b><BigNum n={g.voice.h} dec={1}/></b><small>часов в войсах</small></div>
    </div>
    <button className="link thanks-out" onClick={go.out}>Выйти</button>
  </div>)
  return s
}

// прогрев кэша: тянем все картинки рекапа (аватарки, /media/, эмодзи) сразу, не дожидаясь слайдов. ключ 'text' пропускаем — там могут быть ссылки из сообщений
const warm=o=>{const w=(x,k)=>{if(Array.isArray(x))return x.forEach(e=>w(e,k));if(x&&typeof x==='object')return Object.entries(x).forEach(([a,b])=>w(b,a));if(k!=='text'&&typeof x==='string'&&/^(https?:\/\/|\/media\/)/.test(x)){const im=new Image();im.src=x}};w(o)}

export default function App(){
  const[me,setMe]=useState(undefined),[r,setR]=useState(null),[ev,setEv]=useState([]),[i,setI]=useState(0)
  // scrollRef — скроллер слайдов (.f-body со scroll-snap): пагинация вертикальным скроллом, не состоянием
  const scrollRef=useRef(null)
  const q=new URLSearchParams(location.search),err=q.get('error'),as=q.get('as')
  useEffect(()=>{api('/api/me').then(setMe)},[])
  const ns=r?slides(r).length:0
  // активный слайд — секция, closest к линии 40% высоты вьюпорта скроллера
  useEffect(()=>{const el=scrollRef.current;if(!el||!r)return
    let raf=0
    const upd=()=>{raf=0
      const sr=el.getBoundingClientRect(),line=sr.top+el.clientHeight*.4
      const kids=[...el.children]
      let cur=0
      kids.forEach((c,j)=>{if(c.getBoundingClientRect().top<=line)cur=j})
      setI(cur)}
    const onScroll=()=>{if(!raf)raf=requestAnimationFrame(upd)}
    el.addEventListener('scroll',onScroll,{passive:true})
    window.addEventListener('resize',onScroll)
    upd()
    return()=>{el.removeEventListener('scroll',onScroll);window.removeEventListener('resize',onScroll);cancelAnimationFrame(raf)}}
  , [r])
  // слайд «въехал» во вьюпорт (.in) — контент поднимается снизу; адаптация колодных .s-in/.s-out под скролл
  useEffect(()=>{const el=scrollRef.current;if(!el||!r)return
    const io=new IntersectionObserver(es=>es.forEach(e=>e.target.classList.toggle('in',e.isIntersecting)),{root:el,threshold:.25})
    for(const c of el.children)io.observe(c)
    return()=>io.disconnect()},[r])
  const goTo=n=>{const el=scrollRef.current;if(!el)return
    el.children[Math.max(0,Math.min(ns-1,n))]?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'})}
  // стрелки клавиатуры листают слайды, как кнопки ←/→ (плюс вверх/вниз, PageUp/Down, Home/End)
  useEffect(()=>{if(!ns)return
    const kd=e=>{if(e.metaKey||e.ctrlKey||e.altKey)return
      const d={ArrowLeft:-1,ArrowUp:-1,PageUp:-1,ArrowRight:1,ArrowDown:1,PageDown:1}[e.key]
      if(d!=null){e.preventDefault();goTo(i+d)}
      else if(e.key==='Home'){e.preventDefault();goTo(0)}
      else if(e.key==='End'){e.preventDefault();goTo(ns-1)}}
    window.addEventListener('keydown',kd)
    return()=>window.removeEventListener('keydown',kd)},[ns,i])
  const start=()=>Promise.all([api(as?'/api/recap?as='+as:'/api/recap'),api('/api/events')]).then(([d,e])=>{setR(d);setEv(e?.events||[]);setI(0);warm(d)})
  const out=()=>api('/auth/logout',{method:'POST'}).then(()=>{setMe(null);setR(null);setEv([])})
  const go={out}
  let body
  if(me===undefined)body=<p>Загрузка…</p>
  else if(!me)body=<Gate error={err} me={null}>
    <h1 className="gate-h">Рекап<br/>{YEAR}</h1>
    {err?<p className="gate-sub">{ERR[err]||ERR.auth}</p>:<p className="gate-sub">{SITE_TITLE}. Только для участников сервера</p>}
    <a className="btn gate-btn" href="/auth/login">Войти через Discord</a>
  </Gate>
  else if(!r)body=<Gate me={me}>
    <h1 className="gate-h">Привет,<br/>{me.name}!</h1>
    <button className="gate-btn" onClick={start}>Получить рекап</button>
    <button className="link" onClick={out}>Выйти</button>
  </Gate>
  else{const s=slides(r,go,ev,scrollRef),p=r.global?.period,fr=p?`${dmy(p.from)}–${dmy(p.to)}`:''
    body=<>
      {r.me?.top&&<BlurBg top={r.me.top} me={r.me} slide={i}/>}
      <Frame period={fr} scrollRef={scrollRef}>
        {s.map((x,j)=>x.type===EventsSec?cloneElement(x,{num:j+1,total:s.length}):<section className="sec" key={j}><div className="sec-c">{x}</div><footer className="f-bot"><span className="f-num">{hh(j+1)} / {hh(s.length)}</span></footer></section>)}
      </Frame>
      <div className="nav"><button disabled={!i} onClick={()=>goTo(i-1)}>←</button>{i<s.length-1?<button onClick={()=>goTo(i+1)}>→</button>:<button onClick={()=>goTo(0)}>В начало</button>}</div>
    </>}
  return <main>{as&&<p className="as">🔎 тест-режим: {as}</p>}{body}</main>
}
