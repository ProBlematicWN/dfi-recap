import {useEffect,useMemo,useRef,useState,cloneElement} from 'react'
import{createPortal}from'react-dom'
import{forceSimulation,forceLink,forceManyBody,forceCollide,forceX,forceY}from'd3-force'
const api=(u,o)=>fetch(u,{credentials:'include',...o}).then(r=>r.ok?r.json():null)
// единый формат чисел на всём сайте: 14 140,5 (группировка + запятая в дроби через ru-RU)
const ru=(n,d=0)=>n.toLocaleString('ru-RU',{minimumFractionDigits:d,maximumFractionDigits:d})
const fh=n=>n>=1?`${ru(n,1)} ч`:`${Math.round(n*60)} мин`
const hh=i=>String(i).padStart(2,'0')
const msgWord=n=>n%10===1&&n%100!==1?'сообщение':'сообщений'
// счётчик: число «набегает» от 0 при попадании в вьютпорт (~0.9s, ease-out) — как на main, где слайд монтировался при листании.
// При prefers-reduced-motion — сразу готовое
function useCount(n){
  const rm=typeof matchMedia!=='undefined'&&matchMedia('(prefers-reduced-motion:reduce)').matches
  const[v,setV]=useState(rm?n:0)
  const ref=useRef(null)
  useEffect(()=>{if(rm||!n)return
    const el=ref.current;if(!el)return
    let raf=0
    const run=()=>{let t0;const step=t=>{t0??=t;const p=Math.min((t-t0)/900,1)
      setV(n*(1-Math.pow(1-p,3)))
      if(p<1)raf=requestAnimationFrame(step)}
      setV(0);raf=requestAnimationFrame(step)}
    // считаем только когда видно, иначе на скролл-странице забег бы отыграл вне экрана при загрузке; при повторном въезде — заново
    const io=new IntersectionObserver(es=>es.forEach(e=>{cancelAnimationFrame(raf);if(e.isIntersecting)run()}),{threshold:.4})
    io.observe(el)
    return()=>{io.disconnect();cancelAnimationFrame(raf)}},[n])
  return[v,ref]
}
// fmt — своя функция формата (напр. fh для «12.3 ч*/), dec — знаков после запятой
const BigNum=({n,fmt,dec})=>{const[v,ref]=useCount(n)
  return <span ref={ref}>{fmt?fmt(v):dec!=null?ru(v,dec):ru(Math.round(v))}</span>}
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
function PeriodChart({series,totals}){
  const[per,setPer]=useState('m')
  const[sel,setSel]=useState(null)
  const rows=series?.[per]||[]
  if(!rows.length)return null
  const mxN=Math.max(...rows.map(r=>r.n),1),mxH=Math.max(...rows.map(r=>r.h),.1)
  const cur=sel!=null?rows[sel]:null
  // итог — из данных (не сумма округлённых столбцов), сумма столбцов — только фолбэк
  const H=totals?.h??rows.reduce((a,r)=>a+r.h,0)
  // отсечка времён года: тик под столбцом там, где сезон месяца меняется (12–2 зима, 3–5 весна, 6–8 лето, 9–11 осень); у недель сезон — по месяцу начала
  const seas=k=>{const mo=+k.slice(5,7);return mo===12||mo<=2?0:mo<=5?1:mo<=8?2:3}
  const ticks=<div className="pticks">{rows.map((r,i)=><i key={r.k} className={i<rows.length-1&&seas(rows[i+1].k)!==seas(r.k)?'b':''}/>)}</div>
  // сброс выделения — при уходе с графика ЦЕЛИКОМ, а не с каждого столбика (иначе текст мелькает при ведении курсора вдоль)
  const chart=(val,mx)=>(<div className="hchart pch" key={per} onPointerLeave={e=>e.pointerType==='mouse'&&setSel(null)}>
    {rows.map((r,i)=><div className="hcol" key={r.k} onPointerEnter={e=>e.pointerType==='mouse'&&setSel(i)} onClick={()=>setSel(i)}>
      <i className={i===sel?'pk':''} style={{height:`${val(r)/mx*100}%`,'--i':i}}/>
    </div>)}
  </div>)
  return <>
    <div className="pnav">
      {[['m','месяц'],['w','неделя']].map(([k,t])=><button key={k} className={per===k?'on':''} onClick={()=>{setPer(k);setSel(null)}}>{t}</button>)}
    </div>
    <div className="pblocks">
      <div>
        {chart(r=>r.n,mxN)}
        {ticks}
        <p className="hread">{cur&&<span key={cur.k} className="hfade">{cur.label} — {ru(cur.n)} {msgWord(cur.n)}</span>}</p>
      </div>
      <div>
        <p className="plabel pv">войс</p>
        <div className="ph">
          <div className="big pbig"><BigNum n={H} fmt={fh}/></div>
          <p className="psub">суммарных часов в войсе · ≈ {ru(Math.round(H/24))} суток</p>
        </div>
        <div className="hchart pch pcv" key={'v'+per} onPointerLeave={e=>e.pointerType==='mouse'&&setSel(null)}>
          {rows.map((r,i)=><div className="hcol" key={r.k} onPointerEnter={e=>e.pointerType==='mouse'&&setSel(i)} onClick={()=>setSel(i)}>
            <i className={i===sel?'pk':''} style={{height:`${r.h/mxH*100}%`,'--i':i}}/>
          </div>)}
        </div>
        {ticks}
        <p className="hread">{cur&&<span key={'v'+cur.k} className="hfade">{cur.label} — {fh(cur.h)} в войсе</span>}</p>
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
const ERR={not_member:'Только для участников сервера',state:'Не вышло войти — попробуй ещё раз',auth:'Не вышло войти — попробуй ещё раз'}

// общий граф: SVG + d3-force. Расклад считается заранее (300 синхронных тиков), ноды статичны
export function Graph({g,me}){
  const[sel,setSel]=useState(null)
  // на узких экранах svg ужимается сильнее всего — размеры в user-units увеличиваем, иначе на 375px аватар/подпись мельчают нужного px-минимума
  const small=typeof matchMedia!=='undefined'&&matchMedia('(max-width:760px)').matches
  // радиус отрисовки (на мобиле крупнее) и зона нажатия ≥40px на экране
  const R=n=>small?Math.max(n.r*2,42):n.r
  const HR=n=>small?Math.max(R(n),54):Math.max(n.r,26)
  const{nodes,links,vb}=useMemo(()=>{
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
    return{nodes:ns,links:ls,vb:xs.length?{x0,y0,w:x1-x0,h:y1-y0}:null}
  },[g])
  const maxW=Math.max(...links.map(l=>l.w),1)
  const nbr=useMemo(()=>{if(!sel)return null
    const s=new Set([sel])
    for(const l of links){if(l.source.id===sel)s.add(l.target.id);if(l.target.id===sel)s.add(l.source.id)}
    return s},[sel,links])
  if(!vb)return null
  const s=nodes.find(n=>n.id===sel)
  const top=s?links.filter(l=>l.source.id===sel||l.target.id===sel).sort((a,b)=>b.w-a.w).slice(0,3)
    .map(l=>({...((l.source.id===sel?l.target:l.source)),w:l.w})):[]
  // без зума/пана: svg letterboxит vb целиком (preserveAspectRatio meet) — граф всегда влезает в экран
  return <>
    <div className="gwrap"><svg className="graph" viewBox={`${vb.x0} ${vb.y0} ${vb.w} ${vb.h}`}>
      {links.map((l,i)=>{const t=l.w/maxW,mine=!sel&&me?.id&&(l.source.id===me.id||l.target.id===me.id),on=sel&&(l.source.id===sel||l.target.id===sel)
        return <line key={i} className="elink" style={{animationDuration:`${2-1.5*t}s`}}
          strokeDasharray="7 5" x1={l.source.x} y1={l.source.y} x2={l.target.x} y2={l.target.y}
          stroke={mine?'var(--accent)':'var(--fg)'} strokeWidth={1+2.5*t+(mine?0.5:0)}
          opacity={sel?(on?Math.min(1,0.55+0.45*t):0.06):(mine?0.9:0.2+0.5*t)}/>})}
      {nodes.map((n,i)=><g key={n.id} transform={`translate(${n.x},${n.y})`} opacity={nbr&&!nbr.has(n.id)?0.15:1}
        onPointerEnter={e=>e.pointerType==='mouse'&&setSel(n.id)}
        onPointerLeave={e=>e.pointerType==='mouse'&&setSel(null)}
        onPointerUp={e=>e.pointerType!=='mouse'&&setSel(s=>s===n.id?null:n.id)}>
        <defs><clipPath id={`gc${i}`}><circle r={R(n)}/></clipPath></defs>
        <circle r={HR(n)} fill="transparent" stroke="none"/>
        <image href={n.avatar} x={-R(n)} y={-R(n)} width={2*R(n)} height={2*R(n)} clipPath={`url(#gc${i})`} preserveAspectRatio="xMidYMid slice"/>
        <circle r={R(n)} fill="none" stroke={sel===n.id||(!sel&&n.id===me?.id)?'var(--accent)':'var(--line)'} strokeWidth={(sel===n.id||(!sel&&n.id===me?.id))?2.5:1}/>
        <text className="glabel" y={R(n)+(small?36:17)} textAnchor="middle">{cut(n.name)}</text>
      </g>)}
    </svg></div>
    <p className="ginfo">{s&&<><UserChip user={s}/>&ensp;связи:&ensp;{top.length?top.map(o=><UserChip key={o.id} user={o} extra={o.w}/>):'нет'}</>}</p>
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
function MsgCard({me,text,rx,att,cl,color,reactions,emoji,emojiImg,ts,ch,lg,fwd}){
  return <div className={lg?'bbg-msg bbg-msg--lg':'bbg-msg'}>
    <Av src={me.avatar} n={40}/>
    <div className="bbg-body">
      <div className="bbg-head"><b className="bbg-nm">{me.name}</b>{ts&&<span className="bbg-ts">{ts&&new Date(ts).toLocaleDateString('ru',{day:'numeric',month:'long'})}</span>}{ch&&<span className="bbg-ch">{ch}</span>}</div>
      {fwd?<div className="bbg-fwd">↱ переслано</div>:null}
      <div className="bbg-text" style={{'--cl':cl}}>{text}</div>
      {att?.length ? <div className="bbg-atts">{att.slice(0,2).map((a,j)=><a key={j} href={`/media/${a.id}`} target="_blank" rel="noreferrer"><img src={`/media/${a.id}`} alt={a.name} onError={e=>e.currentTarget.style.display='none'}/></a>)}</div> : null}
      {(reactions?.length||emoji)?<span className="bbg-rx">{(reactions?.length?reactions:[{emoji,emojiImg,count:1}]).map((r,j)=><span className="bbg-rxi" key={j}>{r.emojiImg?<img className="bbg-rximg" src={r.emojiImg} alt={r.emoji} title={r.emoji} loading="lazy"/>:r.emoji||<i/>}{r.count}</span>)}</span>:<i className="bbg-rxdot" style={{background:['#f0b232','#5865f2','#3ba55d','#eb459e'][color%4]}}/>}
    </div>
  </div>
}

// хэш-микс с солью на каждое свойство: старый (a*73+b*31)%100 давал у копий одного сообщения left с шагом 31 — глаз читал решётку, «не рандомно»;
// детерминированный джиттер без Math.random, чтобы не мерцало при ререндерах
const jit=(a,b,s)=>{let x=(Math.imul(a+1,73856093)^Math.imul(b+1,19349663)^Math.imul(s+1,83492791))>>>0;x=Math.imul(x^(x>>>15),2654435761)>>>0;return ((x^(x>>>13))>>>0)%100}

// фоновые снежинки: каждый скелетон «сообщения» из u.top дрейфует снизу вверх САМОСТОЯТЕЛЬНО — свой левый край, скорость, фаза и покачивание.
// никаких колонок/строк; разброс — детерминированный джиттер от индексов
function BlurBg({top}){
  if(!top?.length)return null
  const copies = top.length > 10 ? 2 : 4 // снежинок на сообщение: плотность фона; когда сообщений много — кладём по 2, чтобы карточек не множились; на мобиле css прячет каждую вторую
  return <div className="blurbg">
    {top.map((t,i)=>{
      const lines = t.len<=40?1:t.len<=120?2:t.len<=250?3:4
      return Array.from({length:copies},(_,k)=>{
        const [a,b2,c,d,e]=[1,2,3,4,5].map(s=>jit(i,k,s))
        return <div className="bbg-flake" key={`${i}:${k}`} style={{left:`${a}%`, '--sw':`${(b2%90)-45}px`, '--dur':`${32+(c%26)}s`, '--rest':`${(e%70)-10}vh`, animationDelay:`-${d%40}s`}}>
          <MsgCard me={t.author} text={t.text} rx={t.rx} reactions={t.reactions} att={t.att} cl={lines} color={i+k}/>
        </div>
      })
    })}
    <div className="bbg-veil"/>
  </div>
}

// фотки события теми же снежинками, что и фон сайта, но на первом плане и без блюра.
// фазы равноудалены по пути с джиттером ±10% слота; скорость у снежинок разная (длина пути --t0/--t1),
// но цикл у всех один — фазы не расползаются и зазор не схлопывается;
// по x разброс по всей ширине; размер случайный в -50%..+20% от базового, и если снежинка
// перекрывается по x с соседней по фазе и выше зазора между ними — усаживается (см. цикл ниже);
// край/покачивание/статичный режим — детерминированный джиттер jit
function ImgFlakes({imgs,alt,onPick,static:st}){
  if(!imgs?.length)return<div className="ev-none">фоток пока нет</div>
  // статичный режим (событие с static:true в events.json) — фотки стоят ровно, без дрейфа снежинок
  if(st)return<div className="ev-static">{imgs.map(src=><img key={src} src={src} alt={alt} onClick={()=>onPick?.(src)}/>)}</div>
  const M=imgs.length,DUR=44
  const iw=window.innerWidth,ih=window.innerHeight
  const base=Math.min(390,Math.max(225,0.3*iw)) // тот же clamp, что в CSS (-25% к размеру снежинок)
  const panelW=(iw>760?0.48:0.92)*iw // примерная ширина .ev-right — переводит оверлап по x в проценты панели
  const slot=170/M/100*ih // зазор по y между соседними по фазе снежинками
  const AS=0.62 // shortcut: пропорции фоток ~16:10, до загрузки height неизвестен
  const f=imgs.map((src,i)=>{
    const[a,b2]=[1,2].map(s=>jit(i,s,7))
    return{src,b2,ph:(i+(b2%21-10)/100)/M,k:[0.9,1,1.1][b2%3],L:a%60,s:0.5+0.7*(a%100)/100}
  })
  // размер под оверлап: если у снежинки есть сосед по фазе (слот ±10% джиттера), с которым она пересекается по x, — режем её сверху так, чтобы наложение было не глубже ~40% высоты (глубже выглядит как «налезают»); свободным по x полный диапазон
  for(let i=0;i<f.length;i++){
    const W=base*f[i].s
    if(f.some((o,j)=>j!==i&&Math.min(Math.abs(o.ph-f[i].ph),1-Math.abs(o.ph-f[i].ph))<=1.15/M&&Math.abs(o.L-f[i].L)<(W+base*o.s)/panelW*50))f[i].s=Math.max(0.5,Math.min(f[i].s,slot/(0.6*AS*base)))
  }
  return <div className="ev-flakes">
    {f.map(({src,b2,ph,k,L,s})=>{
      return <div className="ev-flake" key={src} style={{left:`${L}%`,'--s':s.toFixed(2),'--sw':`${(b2%60)-30}px`,'--t0':`${Math.round(100*k)}vh`,'--t1':`${Math.round(-70*k)}vh`,'--dur':`${DUR}s`,'--rest':`${90-ph*110}vh`,animationDelay:`-${(ph*DUR).toFixed(1)}s`}}>
        <img src={src} alt={alt} onClick={()=>onPick?.(src)} />
      </div>
    })}
  </div>
}
// «События года»: пин-секция — каждое событие на весь экран (слева текст, справа слайд-шоу),
// вертикальный скролл гонит панели вбок. Высота секции = вьюпорт + оверфлоу трека (считаем сами).
function EventsSec({events,scrollRef,num,total}){
  const secRef=useRef(null),pinRef=useRef(null),trackRef=useRef(null)
  // лайтбокс: клик по снежинке — фото в оригинальном размере, но не больше 80% вьюпорта;
  // рендерим порталом в body: у .ev-track will-change:transform, иней сайд-фиксы считались бы от трека
  const[lb,setLb]=useState(null)
  useEffect(()=>{
    if(!lb)return
    const h=e=>{if(e.key==='Escape')setLb(null)}
    window.addEventListener('keydown',h)
    return()=>window.removeEventListener('keydown',h)
  },[lb])
  // панель на каждое событие; год — самый частый среди событий, иначе год сайта
  const{evs,year}=useMemo(()=>{
    const ys={}
    for(const e of events||[])if(e?.date)ys[e.date.slice(0,4)]=(ys[e.date.slice(0,4)]||0)+1
    const year=Object.entries(ys).sort((a,b)=>b[1]-a[1])[0]?.[0]||String(YEAR)
    // порядок событий — как в events.json (юзер расставляет сам), даты не сортируют и не обязательны; фильтр по году только для записей с датой
    const evs=(events||[]).filter(e=>!e?.date||e.date.startsWith(year))
    return{evs,year}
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
    }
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
  },[evs,scrollRef])
  return <section className="ev-sec" ref={secRef}>
    <div className="ev-pin" ref={pinRef}>
      <header className="ev-t"><h2>События года</h2><span>{year}</span></header>
      <div className="ev-track" ref={trackRef}>
        {evs.map(e=><article className="ev-panel" key={e.date+e.title}>
          <div className="ev-left">
            <h3>{e.title}</h3>
            {e.text&&<p>{e.text}</p>}
          </div>
          <div className="ev-right"><ImgFlakes imgs={e.imgs||[]} alt={e.title} onPick={setLb} static={e.static}/></div>
        </article>)}
      </div>
      <footer className="f-bot"><span className="f-num">{hh(num)} / {hh(total)}</span></footer>
    </div>
    {lb&&createPortal(<div className="ev-lb" onClick={()=>setLb(null)}><img src={lb} alt="" onClick={e=>e.stopPropagation()} /></div>,document.body)}
  </section>
}

// карточка-сводка на финальном слайде: рисуем канвасом — тот же канвас показываем на слайде, копируем в буфер и скачиваем
function drawSummary(cv,u,av){
  const W=560,H=380,S=3,P=28 // S=3 — карточка на больших экранах шире 560, чтобы не мыльлась
  cv.width=W*S;cv.height=H*S
  const x=cv.getContext('2d');x.scale(S,S)
  const F=(w,s)=>`${w} ${s}px "Inter Tight",system-ui,sans-serif`
  const fit=(s,max)=>{if(x.measureText(s).width<=max)return s;while(s.length>1&&x.measureText(s+'…').width>max)s=s.slice(0,-1);return s+'…'}
  x.fillStyle='#181F54';x.beginPath();x.roundRect(.5,.5,W-1,H-1,10);x.fill()
  x.strokeStyle='rgba(250,249,246,.14)';x.stroke()
  // шапка: аватар, имя, место по активности
  if(av){x.save();x.beginPath();x.arc(P+28,P+28,28,0,7);x.clip();x.drawImage(av,P,P,56,56);x.restore()}
  else{x.fillStyle='#C9D0F2';x.beginPath();x.arc(P+28,P+28,28,0,7);x.fill()}
  x.textBaseline='alphabetic'
  x.fillStyle='#FAF9F6';x.font=F(700,20)
  x.fillText(fit(u.name,W-170),P+72,P+36)
  x.fillStyle='#8E94C4';x.font=F(600,13)
  x.fillText(`#${u.rank} по активности`,P+72,P+58)
  // большое число
  x.fillStyle='#EA1E63';x.font=F(800,54)
  x.fillText(ru(u.n),P,168)
  x.fillStyle='#8E94C4';x.font=F(600,13)
  x.fillText('сообщений за год',P,190)
  // факты в две колонки
  const cw=(W-2*P-24)/2
  const facts=[['вложений',ru(u.att)],['реакций получено',ru(u.rx_in)],['упоминаний',ru(u.ment)],['реакций поставлено',ru(u.rx_out)],['ответов тебе',ru(u.repl_in)],['в войсе',u.voice?`${fh(u.voice.h)} · #${u.voice.rank}`:'—']]
  facts.forEach(([k,v],i)=>{const cx=P+(i%2)*(cw+24),cy=236+((i/2)|0)*30
    x.fillStyle='#8E94C4';x.font=F(500,13);const kw=x.measureText(k).width;x.fillText(k,cx,cy)
    x.fillStyle='#FAF9F6';x.font=F(700,13);const vw=x.measureText(v).width
    // пунктир-лидер от подписи до значения (как в оглавлении)
    if(cx+kw+10<cx+cw-vw-10){x.save();x.strokeStyle='rgba(250,249,246,.25)';x.lineWidth=1;x.setLineDash([1.5,4])
      x.beginPath();x.moveTo(cx+kw+10,cy);x.lineTo(cx+cw-vw-10,cy);x.stroke();x.restore()}
    x.textAlign='right';x.fillText(v,cx+cw,cy);x.textAlign='left'})
  // топ-канал и топ-слово
  x.font=F(500,12);x.fillStyle='#8E94C4'
  const ch=u.ch?.[0],w=u.w?.[0]
  x.fillText(fit(`топ-канал: #${ch?.[0]??'—'}${ch?' · '+ru(ch[1]):''}`,cw),P,332)
  x.textAlign='right';x.fillText(fit(`топ-слово: ${w?`"${w[0]}" · ${ru(w[1])}`:'—'}`,cw),W-P,332);x.textAlign='left'
  // подвал
  x.font=F(600,11);x.fillText(`Рекап ${YEAR} · ${SITE_TITLE}`,P,H-22)
}
function SummaryCard({u}){
  const ref=useRef(null),[av,setAv]=useState(null),[ok,setOk]=useState(false)
  useEffect(()=>{setAv(null)
    if(!u.avatar)return
    const im=new Image();im.onload=()=>setAv(im);im.src=u.avatar
    return()=>{im.onload=null}},[u])
  // шрифт мог ещё не доехать — перерисовываем, когда готов
  useEffect(()=>{const draw=()=>ref.current&&drawSummary(ref.current,u,av)
    draw();document.fonts?.ready.then(draw)},[u,av])
  const blob=()=>new Promise(r=>ref.current.toBlob(r,'image/png'))
  const copy=async()=>{try{await navigator.clipboard.write([new ClipboardItem({'image/png':await blob()})]);setOk(true);setTimeout(()=>setOk(false),1500)}catch{}}
  const dl=async()=>{const b=await blob(),a=document.createElement('a')
    a.href=URL.createObjectURL(b);a.download=`рекап-${YEAR}-${u.name}.png`;a.click();URL.revokeObjectURL(a.href)}
  return <div className="sumcard">
    <canvas ref={ref} className="sumcv" role="img" aria-label="сводка по тебе за год"/>
    <div className="sumbtns">
      <button onClick={copy}>{ok?'Скопировано ✓':'Копировать'}</button>
      <button onClick={dl}>Скачать</button>
    </div>
  </div>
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
      {u.best&&<div className="bestcard"><p className="besttitle">Самое популярное сообщение</p><div className="bestrow"><MsgCard me={u} text={u.best.text||'вложение'} rx={u.best.rx} reactions={u.best.reactions} att={u.best.attachments} cl={8} color={0} ts={u.best.ts} ch={u.best.ch} lg fwd={u.best.fwd}/>{u.best.link&&<a className="btn bestbtn" href={u.best.link} target="_blank" rel="noreferrer">Посмотреть</a>}</div></div>}
    </div></div>)
  }
  if(u?.voice)s.push(<div className="hslide"><h2 className="hours-h">Твоя<br/>активность<br/>в войсах</h2><div className="hbody">
    <div className="big"><BigNum n={u.voice.h} fmt={fh}/></div>
    <div className="facts"><span>место <b>#{u.voice.rank}</b></span><span>сессий: <b>{u.voice.sessions}</b></span>{u.voice.top&&<span>любимый войс: <b>{u.voice.top}</b></span>}</div>
  </div></div>)
  if(!s.length)s.push(<div className="hslide"><h2>Тебя нет в<br/>статистике</h2><div className="hbody"><p>За этот период от тебя нет данных. Посмотрим на сервер.</p></div></div>)
  s.push(<div className="hslide"><div className="slide-l"><h2>Сервер в<br/>цифрах</h2><p className="sdesc">Активность сервера за год.</p></div><div className="hbody">
    <p className="plabel pt">текст</p>
    <div className="big"><BigNum n={g.n}/></div>
    <div className="facts"><span>от <b>{g.members}</b> человек · реакций: <b>{ru(g.rx)}</b></span></div>
    <PeriodChart series={g.series} totals={{h:g.voice.h}}/>
  </div></div>)
  s.push(<EventsSec key="ev" events={ev} scrollRef={scrollRef}/>)
  s.push(<div className="hslide"><div className="slide-l"><h2 className="tails">Топ<br/>чаттеров</h2><p className="sdesc">Кто больше всех общался за год.</p></div><div className="hbody">
    {g.top.map((t,i)=><p className="trow" key={i}><b className="rk">{String(i+1).padStart(2,'0')}</b><Av src={t.avatar} title={t.name}/>{t.name}<span>{ru(t.n)}</span></p>)}
    {g.voice.top.length>0&&<><p className="lbl">В войсе</p>{g.voice.top.map((t,i)=><p className="trow" key={t.name}><b className="rk">{String(i+1).padStart(2,'0')}</b><Av src={t.avatar} title={t.name}/>{t.name}<span>{fh(t.h)}</span></p>)}</>}
  </div></div>)
  s.push(<div className="hslide"><div className="slide-l"><h2 className="tails">Когда оживает<br/>сервер</h2><p className="sdesc">Когда сервер самый активный?</p></div><div className="hbody">
    <HoursChart a={g.hours}/>
    <List items={g.ch}/>
  </div></div>)
  if(g.graph&&u?.n&&g.graph.e.some(([a,b])=>a===u.id||b===u.id))
    s.push(<div className="hslide"><div className="slide-l"><h2>Твои<br/>связи</h2><p className="sdesc">Твои три главные связи - люди, с которыми больше всего переписываешься.</p></div><div className="hbody">
      <Tri u={u} g={g}/>
    </div></div>)
  if(g.graph){const onMap=g.graph.e.some(([a,b,w])=>w>1&&(a===u?.id||b===u?.id))
    s.push(<div className="hslide graphslide"><div className="graph-l"><h2>Карта связей</h2><p className="sdesc">Каждая точка - участник сервера, линии - кто с кем общался.</p>{!onMap&&<p className="gmiss">Недостаточно активности за {YEAR} чтобы попасть на карту =(</p>}</div><div className="hbody">
      <Graph g={g} me={u}/>
    </div></div>)}
  s.push(<div className="hslide"><div className="slide-l"><h2 className="tails">Слова<br/>сервера</h2><p className="sdesc">Слова, которыми сервер говорит чаще всего за год.</p></div><div className="hbody">
    <List items={g.w}/>
  </div></div>)
  s.push(<div className="hslide thanks">
    <div className="thanks-l">
      <h2 className="thanks-h">Спасибо,<br/>что ты здесь</h2>
      <div className="thanks-nums">
        <div><b><BigNum n={g.n}/></b><small>сообщений</small></div>
        <div><b><BigNum n={g.members}/></b><small>человек</small></div>
        <div><b><BigNum n={g.voice.h} dec={1}/></b><small>часов в войсах</small></div>
      </div>
      <button className="link thanks-out" onClick={go.out}>Выйти</button>
    </div>
    {u?.n&&<SummaryCard u={u}/>}
  </div>)
  return s
}

// прогрев кэша: тянем все картинки рекапа (аватарки, /media/, эмодзи) сразу, не дожидаясь слайдов. ключ 'text' пропускаем — там могут быть ссылки из сообщений
const warm=o=>{const w=(x,k)=>{if(Array.isArray(x))return x.forEach(e=>w(e,k));if(x&&typeof x==='object')return Object.entries(x).forEach(([a,b])=>w(b,a));if(k!=='text'&&typeof x==='string'&&/^(https?:\/\/|\/media\/|\/avatar\/)/.test(x)){const im=new Image();im.src=x}};w(o)}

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
  // стрелки клавиатуры листают слайды, как кнопки ←/→ (плюс вверх/вниз, PageUp/Down, Home/End);
  // внутри секции «События года» ←/→ сначала листают события (панорама на панель), на край секции — переходят в соседний слайд
  useEffect(()=>{if(!ns)return
    const evStep=d=>{
      const el=scrollRef.current,sec=el?.children[i]
      if(!sec?.classList?.contains('ev-sec'))return false
      const f=el.getBoundingClientRect(),r=sec.getBoundingClientRect()
      const ov=sec.offsetHeight-el.clientHeight,n=sec.querySelectorAll('.ev-panel').length
      if(ov<=0||n<2)return false
      const step=ov/(n-1),off=f.top-r.top
      if(off<-4||off>ov+4)return false
      const idx=Math.max(0,Math.min(n-1,Math.round(off/step)))
      const tgt=d>0?(idx<n-1?idx+1:null):(idx>0?idx-1:null)
      if(tgt==null)return false
      el.scrollTo({top:r.top-f.top+el.scrollTop+tgt*step,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})
      return true}
    const kd=e=>{if(e.metaKey||e.ctrlKey||e.altKey)return
      if(document.querySelector('.ev-lb'))return // лайтбокс открыт — стрелки слайдам не принадлежат
      const d={ArrowLeft:-1,ArrowUp:-1,PageUp:-1,ArrowRight:1,ArrowDown:1,PageDown:1}[e.key]
      if(d!=null){e.preventDefault();if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&evStep(d))return;goTo(i+d)}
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
      {r.me?.top&&<BlurBg top={r.me.top}/>}
      <Frame period={fr} scrollRef={scrollRef}>
        {s.map((x,j)=>x.type===EventsSec?cloneElement(x,{num:j+1,total:s.length}):<section className="sec" key={j}><div className="sec-c">{x}</div><footer className="f-bot"><span className="f-num">{hh(j+1)} / {hh(s.length)}</span></footer></section>)}
      </Frame>
    </>}
  return <main>{as&&<p className="as">🔎 тест-режим: {as}</p>}{body}</main>
}
