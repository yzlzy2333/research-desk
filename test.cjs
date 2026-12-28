const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
new vm.Script(script);
const key = 'research-desk-v1';
const core = vm.createContext({ URL, Date, crypto: require('node:crypto').webcrypto });
vm.runInContext(script.split('let storageOK=true')[0], core);
const run = (code) => vm.runInContext(code, core);
const stamp = '2030-01-01T00:00:00Z';
const fixture = (kind, field, value) => `(() => {
 const s = validateState(initialState());
 s[${JSON.stringify(kind)}].push({id:'fixture',title:'Synthetic fixture',updated:${JSON.stringify(stamp)},[${JSON.stringify(field)}]:${JSON.stringify(value)}});
 return validateState(s);
})()`;
test('blank default state', () => {
  const s=run('validateState(initialState())');
  assert.equal(s.papers.length,0);assert.equal(s.experiments.length,0);assert.equal(s.decisions.length,0);
});
test('validate unsafe URLs and HTML', () => {
  assert.equal(run('validUrl("javascript:alert(1)")'),'');
  assert.equal(run('validUrl("https://test: secret@example.com")'),'');
  assert.equal(run('escapeHtml("<img src=x>")'),'&lt;img src=x&gt;');
});
test('reject schema mismatch, invalid ID and timestamp', () => {
 assert.throws(()=>run('validateState({schema:99})'));
 assert.throws(()=>run('validateState({schema:1,papers:[{id:" ",title:"x",updated:"2030-01-01T00:00:00Z"}],experiments:[],decisions:[]})'),/记录 ID/);
 assert.throws(()=>run('validateState({schema:1,papers:[{id:"a",title:"x",updated:"invalid"}],experiments:[],decisions:[]})'),/更新时间/);
});
test('input validation: fractions, metrics, integers, dates', () => {
 for(const [field,val] of [['map50','101'],['conf','1.1'],['batch','0'],['seed','99999999999999999999'],['map50','0x10']])
   assert.throws(()=>run(fixture('experiments',field,val)),/数值字段/);
 assert.throws(()=>run(fixture('experiments','date','2030-02-30')),/日期格式/);
 assert.equal(run(fixture('experiments','seed','0')).experiments[0].seed,'0');
 assert.equal(run(fixture('experiments','map50','  ')).experiments[0].map50,'');
});
test('missing metric not zero, pp comparison', () => {
 assert.equal(run('compareMetric("   ", 90)'),null);
 assert.equal(run('compareMetric(0,10)'),10);
 assert.equal(run('compareMetric(80,82.25)'),2.25);
});
test('timestamped merges and deletion tombstones', () => {
 assert.equal(run(`(()=>{let a=validateState(initialState()),b=validateState(initialState());a.papers=[{id:"x",title:"old",updated:"2030-01-01T00:00:00Z"}];b.papers=[{id:"x",title:"new",updated:"2030-01-02T00:00:00Z"}];return mergeState(a,b).papers[0].title})()`),'new');
 assert.equal(run(`(()=>{let a=validateState(initialState()),b=validateState(initialState());a.deleted.papers=[{id:"x",updated:"2030-01-02T00:00:00Z"}];b.papers=[{id:"x",title:"old",updated:"2030-01-01T00:00:00Z"}];return mergeState(a,b).papers.length})()`),0);
});
test('spreadsheet formula protection, Unicode-safe CSV', () => {
 for(const s of ['=1+1',' =1+1','\u00a0@SUM(1,2)','\tformula'])assert.ok(run('csvCell('+JSON.stringify(s)+')').startsWith('"\''));
 assert.equal(run('csvCell("a,b")'),'"a,b"');
 assert.ok(run('toCsv([])').startsWith('\uFEFF'));
});
test('search, Markdown and JSON exports', () => {
 assert.equal(run(`filtered([{title:"example",updated:"2030-01-01T00:00:00Z",status:"待读"}],"EXAMPLE","待读").length`),1);
 assert.ok(run('toMarkdown(initialState())').includes('科研手账'));
 assert.equal(run('validateState(JSON.parse(JSON.stringify(initialState()))).papers.length'),0);
});
/** A unit-level DOM/localStorage mock. This is not a real browser or UI test. */
function harness(saved, failed=false){
 const elements=new Map(), data=new Map();if(saved!==undefined)data.set(key,saved);
 function el(id){if(!elements.has(id))elements.set(id,{id,value:'',innerHTML:'',textContent:'',hidden:false,open:false,classList:{add(){},remove(){},toggle(){}},addEventListener(){},setAttribute(){},removeAttribute(){},focus(){},showModal(){this.open=true},close(){this.open=false},click(){}});return elements.get(id)}
 let form={};const doc={getElementById:el,querySelectorAll:()=>[],addEventListener(){}};
 const context=vm.createContext({document:doc,window:{scrollTo(){},addEventListener(){}},localStorage:{getItem:k=>data.has(k)?data.get(k):null,setItem(k,v){if(failed)throw new Error('quota');data.set(k,v)}},URL,Date,crypto:require('node:crypto').webcrypto,setTimeout:()=>1,clearTimeout(){},FormData:class{get(k){return form[k]??''}}});
 vm.runInContext(script,context);
 return { run:x=>vm.runInContext(x,context),el,data,setForm:r=>form=r };
}
test('mocked dashboard initializes without fixture records',()=>{const h=harness();assert.ok(h.el('stats').innerHTML.includes('论文已读'));assert.equal(h.run('state.experiments.length'),0)});
test('mocked experiment create, compare, delete, undo and reload',()=>{
 const h=harness();for (const [title,map50] of [['Fixture A','80'],['Fixture B','82.25']]){
 h.run('openEdit("experiments")');h.setForm({title,map50,status:'已完成',model:'Example',seed:'0',batch:'8'});h.run('saveEditor({preventDefault(){}})');
 }
 let s=JSON.parse(h.data.get(key));assert.equal(s.experiments.length,2);
 h.el('compareA').value=s.experiments[0].id;h.el('compareB').value=s.experiments[1].id;h.run('renderCompare()');
 assert.ok(h.el('compareResult').innerHTML.includes('+2.25 pp'));assert.ok(h.el('compareResult').innerHTML.includes('缺失配置'));
 h.run('delCtx={k:"experiments",id:state.experiments[0].id};$("performDelete").onclick()');
 s=JSON.parse(h.data.get(key));assert.equal(s.experiments.length,1);assert.equal(s.deleted.experiments.length,1);
 h.run('$("undoDelete").onclick()');s=JSON.parse(h.data.get(key));assert.equal(s.experiments.length,2);
 assert.equal(harness(JSON.stringify(s)).run('state.experiments.length'),2);
});
test('corrupt storage is never overwritten',()=>{const h=harness('broken-json');h.run('persist()');assert.equal(h.data.get(key),'broken-json');assert.equal(h.el('exportRecovery').hidden,false)});
test('quota failure warns and retains in-memory state',()=>{const h=harness(undefined,true);h.run('openEdit("papers")');h.setForm({title:'Fixture',status:'待读',level:'尚未核验'});h.run('saveEditor({preventDefault(){}})');assert.equal(h.run('storageOK'),false);assert.equal(h.run('state.papers.length'),1);assert.ok(h.el('toastText').textContent.includes('临时'));assert.equal(h.el('storageWarn').hidden,false)});

