import express from 'express'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
const {DISCORD_CLIENT_ID:ID,DISCORD_CLIENT_SECRET:SECRET,GUILD_ID,REDIRECT_URI,SESSION_SECRET,GUEST_TOKEN,PORT=3000,DATA_FILE='data/recap.json'}=process.env
const DATA=JSON.parse(fs.readFileSync(DATA_FILE,'utf8'))
// аватарки с CDN подменяем на локальный кеш /avatar/:id/:file — файл качается в avatars/ при первом запросе и отдаётся с immutable-кешем
const fixAvatars=o=>{if(typeof o==='string')return o.replace(/https:\/\/cdn\.discordapp\.com\/avatars\/(\d+)\/([a-f0-9_]+)\.(\w+)[^\s"')]*/g,'/avatar/$1/$2.$3');if(Array.isArray(o))return o.map(fixAvatars);if(o&&typeof o==='object')for(const k in o)o[k]=fixAvatars(o[k]);return o}
fixAvatars(DATA)
const MEDIA=fs.existsSync('media/manifest.json')?JSON.parse(fs.readFileSync('media/manifest.json','utf8')):{}
const EVENTS=fs.existsSync('data/events.json')?JSON.parse(fs.readFileSync('data/events.json','utf8')):{events:[]}
// у события поле img = папка в events-media/ с фотками слайд-шоу; список сканируем на запрос — новые фотки видны без рестарта
const EVEXT=new Set(['.png','.jpg','.jpeg','.webp','.gif','.avif'])
const withImgs=e=>{const slug=e.img?path.basename(String(e.img)):null;let imgs=[]
if(slug)try{imgs=fs.readdirSync(path.resolve('events-media',slug)).filter(f=>EVEXT.has(path.extname(f).toLowerCase())).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).map(f=>'/events-media/'+encodeURIComponent(slug)+'/'+encodeURIComponent(f))}catch{}
return{...e,imgs}}
const sign=v=>crypto.createHmac('sha256',SESSION_SECRET).update(v).digest('base64url')
const pack=o=>{const b=Buffer.from(JSON.stringify(o)).toString('base64url');return b+'.'+sign(b)}
const unpack=s=>{if(!s)return;const[b,g]=s.split('.');if(!g||g.length!==sign(b).length||!crypto.timingSafeEqual(Buffer.from(g),Buffer.from(sign(b))))return;const o=JSON.parse(Buffer.from(b,'base64url'));return o.exp>Date.now()?o:undefined}
const cookies=req=>Object.fromEntries((req.headers.cookie||'').split('; ').filter(Boolean).map(c=>{const i=c.indexOf('=');return[c.slice(0,i),c.slice(i+1)]}))
const secure=REDIRECT_URI.startsWith('https')
const setC=(res,n,v,age)=>res.append('Set-Cookie',`${n}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure?'; Secure':''}`)
const app=express()
app.get('/auth/login',(req,res)=>{
  const st=crypto.randomBytes(16).toString('hex');setC(res,'st',st,600)
  res.redirect('https://discord.com/oauth2/authorize?'+new URLSearchParams({client_id:ID,response_type:'code',scope:'identify guilds.members.read',redirect_uri:REDIRECT_URI,state:st,}))
})
app.get('/auth/callback',async(req,res)=>{
  try{
    const{code,state}=req.query
    if(!state||state!==cookies(req).st){console.error('auth: state mismatch');return res.redirect('/?error=state')}
    const t=await(await fetch('https://discord.com/api/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:ID,client_secret:SECRET,grant_type:'authorization_code',code,redirect_uri:REDIRECT_URI})})).json()
    if(!t.access_token){console.error('auth: token exchange:',t);return res.redirect('/?error=auth')}
    // 404 здесь = пользователь не состоит на сервере
    const m=await fetch(`https://discord.com/api/users/@me/guilds/${GUILD_ID}/member`,{headers:{Authorization:`Bearer ${t.access_token}`}})
    if(!m.ok){console.error('auth: not member',m.status);return res.redirect('/?error=not_member')}
    const mem=await m.json(),u=mem.user
    setC(res,'s',pack({id:u.id,name:u.username,exp:Date.now()+604800000}),604800)
    res.redirect('/')
  }catch{res.redirect('/?error=auth')}
})
const gh=x=>crypto.createHash('sha256').update(String(x)).digest('hex') // хеш для сравнения токена без утечки длины/времени
// гостевой режим: сессия не обязательна — доступ по cookie g из секретного входа /?guest=<GUEST_TOKEN>
const auth=(req,res,next)=>{const c=cookies(req),s=unpack(c.s)
if(s){req.user=s;return next()}
if(GUEST_TOKEN&&c.g&&gh(c.g)===gh(GUEST_TOKEN)){req.user={id:null,guest:1,name:'гость'};return next()}
res.status(401).json({error:'unauth'})}
app.get('/api/me',auth,(req,res)=>res.json(req.user))
app.get('/api/recap',auth,(req,res)=>{const q=req.query.as;const me=q?(/^\d+$/.test(q)&&DATA.users[q]||null):DATA.users[req.user.id]||null;if(me?.best)me.best.link=`https://discord.com/channels/${GUILD_ID}/${me.best.chid}/${me.best.mid}`;res.json({me,global:DATA.global})})
// события года — отдельный файл (переживает пересборку рекапа), формат в AGENTS.md
app.get('/api/events',auth,(req,res)=>res.json({events:(EVENTS.events||[]).map(withImgs)}))
app.get('/media/:id',auth,(req,res)=>{const m=MEDIA[req.params.id];if(!m)return res.status(404).end();res.sendFile(path.resolve('media',m.file))})
// фотки событий: файлы из events-media/<slug>/ (basename — защита от path traversal)
app.get('/events-media/:slug/:file',auth,(req,res)=>{const slug=path.basename(req.params.slug),file=path.basename(req.params.file)
if(!EVEXT.has(path.extname(file).toLowerCase()))return res.status(404).end()
res.sendFile(path.resolve('events-media',slug,file))})
app.get('/avatar/:id/:f',auth,async(req,res)=>{
  const{id,f}=req.params
  if(!/^\d+$/.test(id)||!/^[a-f0-9_]+\.[a-z0-9]+$/i.test(f))return res.status(400).end()
  const p=path.resolve('avatars',id+'.'+f)
  const send=()=>res.set('Cache-Control','public,max-age=31536000,immutable').sendFile(p)
  if(fs.existsSync(p))return send()
  try{
    const r=await fetch(`https://cdn.discordapp.com/avatars/${id}/${f}`,{headers:{'User-Agent':'Mozilla/5.0'}})
    if(!r.ok)return res.status(404).end()
    fs.mkdirSync('avatars',{recursive:true})
    fs.writeFileSync(p,Buffer.from(await r.arrayBuffer()))
    send()
  }catch{res.status(404).end()}
})
app.post('/auth/logout',(req,res)=>{setC(res,'s','',0);setC(res,'g','',0);res.json({ok:1})})
// секретный гостевой вход: ставим cookie g и редиректим на URL без токена
app.use((req,res,next)=>{if(GUEST_TOKEN&&req.query.guest&&gh(req.query.guest)===gh(GUEST_TOKEN)){setC(res,'g',GUEST_TOKEN,2592000)
const p={...req.query};delete p.guest;const qs=new URLSearchParams(p).toString()
return res.redirect(req.path+(qs?'?'+qs:''))}
next()})
app.use(express.static('dist'))
app.get('*',(q,r)=>r.sendFile(path.resolve('dist/index.html')))
app.listen(PORT,()=>console.log('http://localhost:'+PORT))
