// смоук-тест графа: рендерим Graph/Tri через react-dom/server и проверяем edge cases
// запуск: node scripts/test_graph.mjs
import {build} from 'esbuild'
import {rmSync} from 'node:fs'
import {join} from 'node:path'
import {createElement as h} from 'react'
import {renderToStaticMarkup as render} from 'react-dom/server'

// бандлим только App.jsx, react/react-dom/d3-force оставляем внешними (cjs react-dom в esm-бандле не собирается)
const out=join(process.cwd(),'scripts','_graph_test_bundle.mjs')
await build({entryPoints:[join(process.cwd(),'src/App.jsx')],jsx:'automatic',bundle:true,
  external:['react','react-dom','react-dom/server','d3-force'],
  format:'esm',platform:'node',outfile:out,logLevel:'silent'})
const{Graph,Tri}=await import(out)
rmSync(out,{force:true})
const ok=[]
const t=(name,cond)=>{ok.push(cond);console.log((cond?'✓':'✗')+' '+name)}

const silent={n:[{id:'a',name:'молчун',avatar:'',n:5}],e:[]}
t('пустой e → молчуны, без падения',render(h(Graph,{g:{graph:silent}})).includes('молчуны'))
t('полностью пустой граф → null',render(h(Graph,{g:{graph:{n:[],e:[]}}} ))=== '')

const dangling={n:[{id:'a',name:'a',avatar:'https://x/a.png?size=64',n:10}],e:[['a','zzz',3]]}
t('ребро на несуществующий id → молчуны',render(h(Graph,{g:{graph:dangling}})).includes('молчуны'))

const norm={n:[{id:'a',name:'vasya-petya-dimension-x',avatar:'https://x/a.png?size=64',n:10},
              {id:'b',name:'petya',avatar:'',n:100}],e:[['a','b',5]]}
const g=render(h(Graph,{g:{graph:norm}}))
t('обычный граф → svg с viewBox',g.includes('<svg')&&g.includes('viewBox='))
t('аватарка с size=128',g.includes('size=128'))
t('круглый clipPath',g.includes('clipPath'))
t('ник длиннее 12 → обрезан',g.includes('vasya-petya…')&&!g.includes('vasya-petya-dimension-x'))

const u={id:'a',name:'vasya'}
t('Tri с одной связью рендерится',render(h(Tri,{u,g:{graph:norm}})).includes('ты'))
t('Tri без связей → null',render(h(Tri,{u:{id:'zz',name:'z'},g:{graph:norm}}))==='')

rmSync(out,{force:true})
if(!ok.every(Boolean))process.exit(1)
console.log('всё ок')
