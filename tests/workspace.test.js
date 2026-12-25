'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const path = require('node:path');

function app() {
  const document = {documentElement:{dataset:{}}, querySelector:()=>({addEventListener(){}}),addEventListener(){}};
  const context = vm.createContext({document,crypto});
  function run(js) {return vm.runInContext(js,context)}
  for(const name of ['samples','icons','core','views','workspace','connections','sea']) {
    run(fs.readFileSync(path.join(__dirname,'../public/'+name+'.js'),'utf8'));
  }
  run('let genJob;state=initial();const c=state.courses[0];');
  return run;
}

test('书架优先选择自己的课程，允许切换，并能处理已移除的课程',()=>{
 const run=app();
 run("state.courses.push({...c,id:'own',sample:null,updated:0})");
 assert.equal(run('selectedCourse().id'),'own');
 assert.equal(run('rememberCourse(c);selectedCourse().id===c.id'),true);
 assert.equal(run('state.courses.shift();selectedCourse().id'),'own');
 assert.match(run('state.courses=[];home()'),/从一份资料开始/);
});
test('知屿与行海共用考点，可回到精确位置并按资料筛选',()=>{
 const run=app();
 run('const p=c.points[3];route=["sea",c.id,p.id]');
 const html=run('seaView(c)');
 assert.ok(html.includes(run('"#atlas/"+c.id+"/"+p.id')));
 assert.ok(html.includes('全组串讲'));
 assert.equal(run('seaVisit.p===p'),true);
 assert.equal(run('ui.src=p.sourceId;pointList(c).split("<details id=").length-1'),run('c.points.filter(x=>x.sourceId===p.sourceId).length'));
 assert.ok(run('pointList(c)').includes(run('"#sea/"+c.id+"/"+p.id')));
});
test('同一学习主题保留相邻证据，内容变化时重新计算，进度变化时复用分组',()=>{
 const run=app();
 assert.equal(run(`const first=connectionsFor(c);first.topics.every(t=>{
  const pts=t.ids.map(id=>first.byId.get(id)), outline=topicOutline(pts,first.edges);
  return outline.rows.every((r,i)=>r.focus&&(!i||r.link))&&pts.includes(outline.center)
 })`),true);
 assert.equal(run('c.points[0].track={ok:true};first===connectionsFor(c)'),true);
 assert.equal(run("c.points[0].body='新定义';first!==connectionsFor(c)"),true);
});
test('资料及课名中特殊字符不会变成页面内容标签',()=>{
 const run=app();
 const result=run(`c.name=c.points[0].body=c.points[0].title=c.sources[0].name='<img onerror="x">';
  route=['sea',c.id,c.points[0].id];home()+courseView(c)+seaView(c)+shelf()`);
 assert.doesNotMatch(result,/<img onerror/);
 assert.match(result,/&lt;img onerror/);
});
test('仅有原文时两个学习区都允许先看资料和再生成',()=>{
 const run=app();
 run('c.points=[];c.history=[];route=["course",c.id]');
 for(const html of [run('courseView(c)'),run('seaView(c)')]){
  assert.match(html,/查看原始资料/);
  assert.match(html,/data-do="generate"/);
 }
});

test('知屿与行海不再重复主导航，保留课程选择和操作',()=>{
 const run=app();
 const id=run('rememberCourse(c);c.id');
 for(const page of ['course','sea']){
  const html=run(`route=["${page}",c.id];${page}View(c)`);
  assert.doesNotMatch(html,/study-nav|考点学习<\/a>|知识串联<\/a>/);
  assert.match(html,/<select[^>]+id="choose-course"/);
  for(const action of ['generate','add','course-menu']){
   assert.ok(html.includes(`data-do="${action}"`),action);
  }
  for(const key of ['course','sea']){
   const nav=run(`navLink("${key}")`);
   assert.ok(nav.includes(`href="#${key==='course'?'atlas':key}/${id}`));
   assert.equal(nav.includes('aria-current="page"'),page===key);
  }
 }
});

test('学习动态柱状图把整体与逐日数值交给读屏',()=>{
 const run=app();
 run('ui.period=7;state.courses=[{...c,id:"own",sample:null,history:[{day:dateKey(-2),ok:true},{day:dateKey(-2),ok:false},{day:dateKey(0),ok:true}]}]');
 const html=run('activity()');
 const bars=html.match(/<div class="bars" role="img" aria-label="([^"]*)">/);
 assert.ok(bars,'.bars 需要 role="img" 和整体 aria-label');
 assert.match(bars[1],/^近 7 天答题统计：周[一二三四五六日] 0 次/);
 assert.match(bars[1],/今天 1 次，合计 3 次，正确率 67%$/);
 assert.match(html,/title="\d+ 月 \d+ 日，2 次答题"/,'逐日提示保留');

 run('state.courses=[{...c,id:"own",sample:null,history:[]}]');
 assert.match(run('activity()'),/role="img" aria-label="近 7 天答题统计：[^"]*合计 0 次，正确率 —"/);

 run('ui.period=14');
 const label=run('activity()').match(/<div class="bars" role="img" aria-label="([^"]*)">/)[1];
 assert.match(label,/^近 14 天答题统计：\d+ 月 \d+ 日 0 次/,'14 天周期用日期区分');

 run('var nodes={"#header":{innerHTML:""},"#foot":{innerHTML:""}};document.querySelector=q=>nodes[q];');
 const rail=state=>run(`volatile=${state};bootError="${state==='false'?'库损坏':''}";header();nodes["#header"].innerHTML`);
 assert.match(rail('false'),/服务异常/,'服务报错不能自称本机工作区');
 assert.match(rail('true'),/临时模式/);
});

test('侧栏以知新、温故、游戏标注入口，分组标题不可点击',()=>{
 const run=app();
 const html=run("const nodes={'#header':{},'#foot':{}};document.querySelector=q=>nodes[q];header();nodes['#header'].innerHTML");
 const groups=[...html.matchAll(/<nav\b[^>]*aria-labelledby="([^"]+)"[^>]*>([\s\S]*?)<\/nav>/g)];
 assert.equal(groups.length,3);
 assert.notEqual(groups[0][1],groups[1][1]);
 const expected=[['知新',['我的资料','知屿','行海','线索','观澜']],['温故',['复习计划','错题本','记忆潮汐']],['游戏',['海难法庭']]];
 groups.forEach(([,id,body],i)=>{
  const [title,links]=expected[i];
  assert.ok(body.trimStart().startsWith('<div class="nav-title" id="'+id+'">'+title+'</div>'));
  assert.equal((body.match(/<a\b/g)||[]).length,links.length);
  assert.deepEqual([...body.matchAll(/<span>([^<]+)<\/span>/g)].map(m=>m[1]),links);
 });
});
