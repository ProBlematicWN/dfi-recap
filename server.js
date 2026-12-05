import express from 'express'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
const {DISCORD_CLIENT_ID:ID,DISCORD_CLIENT_SECRET:SECRET,GUILD_ID,REDIRECT_URI,SESSION_SECRET,PORT=3000,DATA_FILE='data/recap.json'}=process.env
const DATA=JSON.parse(fs.readFileSync(DATA_FILE,'utf8'))
const MEDIA=fs.existsSync('media/manifest.json')?JSON.parse(fs.readFileSync('media/manifest.json','utf8')):{}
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
const auth=(req,res,next)=>{const s=unpack(cookies(req).s);if(!s)return res.status(401).json({error:'unauth'});req.user=s;next()}
app.get('/api/me',auth,(req,res)=>res.json(req.user))
app.get('/api/recap',auth,(req,res)=>{const q=req.query.as;const me=q?DATA.users[q]||Object.values(DATA.users).find(u=>u.name&&u.name.toLowerCase()===String(q).toLowerCase())||null:DATA.users[req.user.id]||null;if(me?.best)me.best.link=`https://discord.com/channels/${GUILD_ID}/${me.best.chid}/${me.best.mid}`;res.json({me,global:DATA.global})})
app.get('/media/:id',auth,(req,res)=>{const m=MEDIA[req.params.id];if(!m)return res.status(404).end();res.sendFile(path.resolve('media',m.file))})
// дизерингованные аватарки (tools/dither_avatars.py → avatars/<id>.png): только для залогиненных, строго из папки
app.get('/avatar/:id.png',auth,(req,res)=>{if(!/^\d+$/.test(req.params.id))return res.status(404).end();const p=path.resolve('avatars',req.params.id+'.png');if(!p.startsWith(path.resolve('avatars')+path.sep))return res.status(404).end();res.set('Cache-Control','public,max-age=604800');res.sendFile(p,(e)=>{if(e)res.status(404).end()})})
app.post('/auth/logout',(req,res)=>{setC(res,'s','',0);res.json({ok:1})})
app.use(express.static('dist'))
app.get('*',(q,r)=>r.sendFile(path.resolve('dist/index.html')))
app.listen(PORT,()=>console.log('http://localhost:'+PORT))
