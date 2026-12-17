const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const styles=process.argv.slice(2);
for(const s of styles){const p=await b.newPage({viewport:{width:1280,height:720},deviceScaleFactor:+process.env.DSF||1});
p.on('console',m=>{if(m.type()==='error')console.log(s,'ERR',m.text())});p.on('pageerror',e=>console.log(s,'PAGEERR',e.message));
const t=Date.now();await p.goto('http://localhost:8765/index.html?style='+s.split(':')[0]+'&view='+(s.split(':')[1]||'bore')+'&biome='+(s.split(':')[2]||''));
await p.waitForFunction('window.DONE===true',{timeout:240000}).catch(e=>console.log(s,'timeout'));
await p.waitForTimeout(300);await p.screenshot({path:'out_'+s.replace(/:/g,'_')+'.png'});console.log(s,'ok',Date.now()-t,'ms');await p.close();}
await b.close();})();
