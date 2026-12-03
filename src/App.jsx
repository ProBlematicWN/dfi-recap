import {useEffect,useState} from 'react'
const api=(u,o)=>fetch(u,{credentials:'include',...o}).then(r=>r.ok?r.json():null)
const fh=n=>n>=1?`${n.toFixed(1)} ч`:`${Math.round(n*60)} мин`
const off=Math.round(-new Date().getTimezoneOffset()/60)
const local=a=>a.map((_,i)=>a[(i-off+24)%24])
const peak=a=>local(a).indexOf(Math.max(...local(a)))
const Bars=({a})=>{const l=local(a),m=Math.max(...l,1);return <div className="bars">{l.map((v,i)=><i key={i} title={`${i}:00 — ${v}`} style={{height:`${v/m*100}%`}}/>)}</div>}
const List=({items})=>items.map(([k,v])=><p key={k}>{k}<span>{v}</span></p>)
const IMG=['png','jpg','jpeg','gif','webp','bmp','svg'],VID=['mp4','webm','mov','ogv'],AUD=['mp3','wav','ogg','m4a','flac']
function Media({a}){const e=(a.name.split('.').pop()||'').toLowerCase(),u='/media/'+a.id,hide=ev=>ev.currentTarget.remove()
 if(IMG.includes(e))return <img loading="lazy" src={u} alt={a.name} className="media" onError={hide}/>
 if(VID.includes(e))return <video controls src={u} className="media" onError={hide}/>
 if(AUD.includes(e))return <audio controls src={u}/>
 return <a href={u} download>📎 {a.name}</a>}

function slides({me:u,global:g}){
  const s=[]
  if(u?.n){
    s.push(<><h2>Твои сообщения</h2><div className="big">{u.n}</div><p>Ты #{u.rank} по активности на сервере</p><p>Вложений: {u.att} · упоминаний: {u.ment}</p></>)
    s.push(<><h2>Когда ты пишешь</h2><Bars a={u.hours}/><p>Пик — около {peak(u.hours)}:00 по твоему времени</p></>)
    s.push(<><h2>Твоё любимое</h2><p>Каналы</p><List items={u.ch}/><p>Слова</p><List items={u.w}/></>)
    s.push(<><h2>Общение</h2>{u.rp[0]&&<p>Чаще всего отвечаешь: <b>{u.rp[0][0]}</b> ({u.rp[0][1]})</p>}<p>Ответов тебе: {u.repl_in}</p><p>Реакций получено: {u.rx_in} · поставлено: {u.rx_out}</p>{u.best&&<blockquote>«{u.best.text||'вложение'}»<small>{u.best.rx} реакций · {u.best.ch}</small></blockquote>}{u.best&&<a className="btn" href={u.best.link} target="_blank" rel="noreferrer">Посмотреть</a>}{u.best?.attachments?.map(a=><Media key={a.id} a={a}/>)}</>)
  }
  if(u?.voice)s.push(<><h2>Голосовые каналы</h2><div className="big">{fh(u.voice.h)}</div><p>Место #{u.voice.rank} · сессий: {u.voice.sessions}</p>{u.voice.top&&<p>Чаще всего: {u.voice.top}</p>}</>)
  if(!s.length)s.push(<><h2>Тебя нет в статистике</h2><p>За этот период от тебя нет данных. Посмотрим на сервер.</p></>)
  s.push(<><h2>Сервер в цифрах</h2><div className="big">{g.n}</div><p>сообщений от {g.members} человек · реакций: {g.rx}</p><p>В голосовых: {fh(g.voice.h)} · пик онлайна: {g.voice.peak}</p></>)
  s.push(<><h2>Топ болтунов</h2>{g.top.map((t,i)=><p key={i}>{i+1}. <img src={t.avatar}/> {t.name}<span>{t.n}</span></p>)}{g.voice.top.length>0&&<><p>В войсе</p>{g.voice.top.map(t=><p key={t.name}>{t.name}<span>{fh(t.h)}</span></p>)}</>}</>)
  s.push(<><h2>Когда оживает сервер</h2><Bars a={g.hours}/><p>Пик — около {peak(g.hours)}:00</p><List items={g.ch}/></>)
  s.push(<><h2>Слова сервера</h2><List items={g.w}/><p>Спасибо, что ты здесь 💜</p></>)
  return s
}

export default function App(){
  const[me,setMe]=useState(undefined),[r,setR]=useState(null),[i,setI]=useState(0)
  const q=new URLSearchParams(location.search),err=q.get('error'),as=q.get('as')
  useEffect(()=>{api('/api/me').then(setMe)},[])
  const start=()=>api(as?'/api/recap?as='+as:'/api/recap').then(d=>{setR(d);setI(0)})
  const out=()=>api('/auth/logout',{method:'POST'}).then(()=>{setMe(null);setR(null)})
  let body
  if(me===undefined)body=<p>Загрузка…</p>
  else if(!me)body=<><h1>Рекап сервера</h1>{err&&<p className="err">{err==='not_member'?'Этот сайт только для участников сервера.':'Не удалось войти, попробуй ещё раз.'}</p>}<a className="btn" href="/auth/login">Войти через Discord</a></>
  else if(!r)body=<><h1>Привет, {me.name}!</h1><button onClick={start}>Получить рекап</button><button className="link" onClick={out}>Выйти</button></>
  else{const s=slides(r);body=<><div className="slide" key={i}>{s[i]}</div><div className="nav"><button disabled={!i} onClick={()=>setI(i-1)}>←</button><span>{i+1}/{s.length}</span>{i<s.length-1?<button onClick={()=>setI(i+1)}>→</button>:<button onClick={()=>setR(null)}>В начало</button>}</div></>}
  return <main>{as&&<p className="as">🔎 тест-режим: {as}</p>}{body}</main>
}
