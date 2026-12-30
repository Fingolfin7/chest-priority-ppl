// Isolated Chrome contexts; no user browser profile, webcam or account is used.
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { parseJsonBackup } from '../src/backup.ts';

async function openDataDialog(page){const data=page.getByLabel('Back up, export, or restore data',{exact:true});if(!await data.isVisible())await page.getByText('More',{exact:true}).click();await data.click();}
async function closeDataDialog(page){await page.getByRole('dialog',{name:'Data & backup'}).getByRole('button',{name:'Close',exact:true}).click();}

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = process.env.PROGRESS_TEST_URL || 'http://127.0.0.1:4187/';
const output = 'outputs/body-progress';
await mkdir(output,{recursive:true});
const fixture = process.env.PROGRESS_REAL_BACKUP ? parseJsonBackup(await readFile(process.env.PROGRESS_REAL_BACKUP,'utf8')) : {workouts:[],sessions:[]};
const history = {};
for (const session of fixture.sessions) (history[session.exercise] ??= []).push({id:session.sessionId,savedAt:session.performedAt,sets:session.sets.map(({id,load,reps})=>({...id ? {id} : {},load,reps}))});
const browser = await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const errors=[];
const context=await browser.newContext({viewport:{width:390,height:844},permissions:['camera']});
// Some Windows Chrome builds end the fake device track on their first frame.
// Keep the default device regression and offer a deterministic stream there.
if(process.env.PROGRESS_CANVAS_CAMERA) await context.addInitScript(()=>{
  navigator.mediaDevices.getUserMedia=async ({audio})=>{
    if(audio!==false)throw Error('Unexpected microphone request')
    const canvas=document.createElement('canvas')
    canvas.width=360;canvas.height=640
    const ctx=canvas.getContext('2d')
    const stream=canvas.captureStream(10)
    const timer=setInterval(()=>{
      if(!stream.active)return clearInterval(timer)
      ctx.fillStyle='#38704a'
      ctx.fillRect(0,0,canvas.width,canvas.height)
    },100)
    return stream
  }
})
await context.addInitScript(({history,workouts})=>{
  if(localStorage.getItem('progress-test-seed')) return;
  localStorage.setItem('progress-test-seed','1');
  localStorage.setItem('rolling-ppl-history-v1',JSON.stringify(history));
  localStorage.setItem('rolling-ppl-workouts-v2',JSON.stringify(workouts));
},{history,workouts:fixture.workouts});
const page=await context.newPage();
page.on('pageerror',error=>errors.push(error.message));
try {
 await page.goto(url);
 if(process.env.PROGRESS_TEST_PRODUCTION) {
   await page.evaluate(()=>navigator.serviceWorker.ready);
   assert.equal(await page.evaluate(async()=>Boolean(await caches.match(new URL('cloud-photo-config.json',location.href).href))),true,'first install caches public backup configuration');
   await page.reload();
 }
 await page.getByRole('button',{name:'Progress',exact:true}).click();
 await page.getByRole('button',{name:'Log weigh-in',exact:true}).click();
 await page.getByLabel('Weight (kg)',{exact:true}).fill('66.2');
 await page.getByRole('button',{name:'Save weigh-in',exact:true}).click();
 await page.getByText('Weigh-in saved on this device.',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Add measurements',exact:true}).click();
 await page.getByLabel('Chest (cm)',{exact:true}).fill('95');
 await page.getByLabel('Waist (cm)',{exact:true}).fill('78');
 await page.getByRole('button',{name:'Save measurements',exact:true}).click();
 await page.getByText('Measurements saved on this device.',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Set a goal',exact:true}).click();
 await page.getByLabel('Goal weight (kg)',{exact:true}).fill('70');
 await page.getByRole('button',{name:'67 kg',exact:true}).click();
 await page.getByRole('button',{name:'Save goal',exact:true}).click();
 await page.getByText('Goal saved. Milestones update automatically.',{exact:true}).waitFor();
 await page.screenshot({path:`${output}/body-mobile.png`,fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'body mobile overflow');
 await page.getByRole('button',{name:'Plan',exact:true}).click();
 await page.getByRole('button',{name:'Edit program',exact:true}).click();
 await page.getByLabel('Program name',{exact:true}).fill('Build toward 70 kg');
 await page.locator('.lift-line').first().click();
 await page.getByLabel('Sets',{exact:true}).first().fill('2');
 await page.getByRole('button',{name:'Save changes',exact:true}).click();
 await page.getByText('Changes saved.',{exact:true}).waitFor();
 await page.screenshot({path:`${output}/plan-mobile.png`,fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'plan mobile overflow');
 await page.getByRole('button',{name:'Progress',exact:true}).click();
 await page.getByRole('tab',{name:'Photos',exact:true}).click();
 await page.getByRole('button',{name:'Guided camera check-in',exact:true}).click();
 await page.waitForFunction(()=>{const video=document.querySelector('video');return video?.readyState>=2 && video.srcObject?.active;});
 const stream=await page.locator('video').evaluate(video=>{window.testCameraTracks=video.srcObject.getTracks();return video.srcObject.active;});
 assert.equal(stream,true);
 await page.getByRole('button',{name:'Capture Front in 3 seconds',exact:true}).click();
 await page.getByText(/Front photo saved for/).waitFor();
 await page.getByRole('button',{name:'Cancel camera',exact:true}).click();
 assert.equal(await page.evaluate(()=>window.testCameraTracks.every(track=>track.readyState==='ended')),true,'camera released after cancel');
 const png=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=200;canvas.height=300;const ctx=canvas.getContext('2d');ctx.fillStyle='#63a3bd';ctx.fillRect(0,0,200,300);return canvas.toDataURL('image/png').split(',')[1];});
 await page.getByLabel('Check-in date',{exact:true}).fill('2026-09-01');
 await page.getByLabel('Add from photos',{exact:true}).setInputFiles({name:'synthetic-front.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await page.getByText(/Front photo added for/).waitFor();
 await page.getByRole('combobox',{name:/Earlier photo/}).waitFor();
 assert.equal(await page.locator('.photo-compare-grid img').count(),2);
 await page.screenshot({path:`${output}/photos-mobile.png`,fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'photos mobile overflow');
 await page.getByRole('button',{name:'Delete',exact:true}).first().click();
 await page.getByRole('button',{name:'Keep photo',exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Keep photo','safe initial dialog focus');
 await page.keyboard.press('Shift+Tab');
 assert.equal(await page.evaluate(()=>Boolean(document.activeElement.closest('[role=alertdialog]'))),true,'dialog keeps keyboard focus');
 await page.keyboard.press('Escape');
 await page.getByRole('alertdialog').waitFor({state:'hidden'});
 assert.equal(await page.locator('.photo-card').count(),2);
 await page.getByRole('button',{name:'Delete',exact:true}).first().click();
 await page.getByRole('button',{name:'Delete photo',exact:true}).click();
 await page.getByText(/removed from this device/).waitFor();
 assert.equal(await page.locator('.photo-card').count(),1);
 await page.getByLabel('Check-in date',{exact:true}).fill('2026-09-02');
 await page.getByLabel('Add from photos',{exact:true}).setInputFiles({name:'synthetic-front-2.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await page.getByText(/Front photo added for/).waitFor();
 await openDataDialog(page);
 const downloadEvent=page.waitForEvent('download');
 await page.getByRole('button',{name:'Download complete backup',exact:true}).click();
 const download=await downloadEvent;
 const backupPath=`${output}/complete-test-backup.json`;
 await download.saveAs(backupPath);
 const backup=JSON.parse(await readFile(backupPath,'utf8'));
 assert.equal(backup.snapshot.completed.length,fixture.workouts.length);
 assert.equal(backup.body.weighIns.length,1);
 assert.equal(backup.body.measurements.length,1);
 assert.deepEqual(backup.body.goal.targets,[67,70]);
 assert.equal(backup.photos.photos.length,2);
 assert.equal(backup.forecastHistory.schemaVersion,1);
 assert.ok(Array.isArray(backup.forecastHistory.snapshots));
 assert.equal(backup.snapshot.planState.phases.length,2);
 assert.equal(JSON.stringify(backup).includes('token'),false);
 await page.getByLabel('Include private photos',{exact:true}).uncheck();
 const recordsEvent=page.waitForEvent('download');
 await page.getByRole('button',{name:'Download records backup',exact:true}).click();
 const recordsDownload=await recordsEvent;
 await recordsDownload.saveAs(`${output}/records-test-backup.json`);
 const recordsBackup=JSON.parse(await readFile(`${output}/records-test-backup.json`,'utf8'));
 assert.equal(recordsBackup.photosIncluded,false);
 assert.equal(recordsBackup.photos.photos.length,0);
 assert.equal(recordsBackup.body.measurements.length,1);
 assert.equal(recordsBackup.snapshot.completed.length,fixture.workouts.length);
 assert.equal(await page.locator('.photo-card').count(),2,'records export preserves local photos');
 const restoredContext=await browser.newContext({viewport:{width:390,height:844}});
 const restored=await restoredContext.newPage();
 restored.on('pageerror',error=>errors.push(error.message));
 await restored.goto(url);
 await openDataDialog(restored);
 await restored.getByRole('button',{name:'Restore',exact:true}).click();
 await restored.getByLabel('Choose complete backup',{exact:true}).setInputFiles(backupPath);
 await restored.getByText('Ready to restore',{exact:true}).waitFor();
 await restored.getByRole('button',{name:'Restore this backup',exact:true}).click();
 await restored.getByText('Backup restored. Existing unrelated records were kept. Photos save locally; enabled photo backup can also upload restored photos.',{exact:true}).waitFor();
 await restored.reload();
 assert.equal(await restored.evaluate(()=>JSON.parse(localStorage.getItem('rolling-ppl-workouts-v2')).length),fixture.workouts.length);
 await restored.getByRole('button',{name:'Plan',exact:true}).click();
 await restored.getByRole('heading',{name:'Build toward 70 kg',exact:true}).waitFor();
 await restored.getByRole('button',{name:'Progress',exact:true}).click();
 await restored.getByRole('heading',{name:'Goal 70 kg',exact:true}).waitFor();
 await restored.getByRole('tab',{name:'Photos',exact:true}).click();
 await restored.getByRole('combobox',{name:/Earlier photo/}).waitFor();
 assert.equal(await restored.locator('.photo-card').count(),2);
 if(process.env.PROGRESS_TEST_PRODUCTION) {
   await restored.evaluate(()=>navigator.serviceWorker.ready);
   await restoredContext.setOffline(true);
   await restored.reload();
   await restored.getByRole('button',{name:'Progress',exact:true}).click();
   await restored.getByRole('tab',{name:'Photos',exact:true}).click();
   await restored.getByRole('combobox',{name:/Earlier photo/}).waitFor();
   assert.equal(await restored.locator('.photo-card').count(),2);
   console.log('PASS: complete backup restored and photos survived offline reload');
 }
 for(const width of [320,1280]) {
   await restored.setViewportSize({width,height:900});
   assert.equal(await restored.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`photos overflow ${width}`);
   await restored.getByRole('tab',{name:'Body',exact:true}).click();
   assert.equal(await restored.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`body overflow ${width}`);
   await restored.getByRole('button',{name:'Plan',exact:true}).click();
   assert.equal(await restored.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`plan overflow ${width}`);
   await restored.getByRole('button',{name:'Progress',exact:true}).click();
   await restored.getByRole('tab',{name:'Photos',exact:true}).click();
 }
 await restored.getByRole('button',{name:'Switch to dark mode',exact:true}).click();
 await restored.screenshot({path:`${output}/photos-desktop-dark.png`,fullPage:true});
 await restored.getByRole('tab',{name:'Body',exact:true}).click();
 await restored.screenshot({path:`${output}/body-desktop-dark.png`,fullPage:true});
 assert.deepEqual(errors,[]);
 console.log(`PASS: body, plans, camera cleanup, photo comparison/delete, backup restore, responsive views; ${fixture.workouts.length} imported workouts.`);
} catch(error) {
 console.log('Camera state:',await page.locator('video').evaluateAll(videos=>videos.map(video=>({ready:video.readyState,paused:video.paused,width:video.videoWidth,visibility:document.visibilityState,active:video.srcObject?.active,tracks:video.srcObject?.getTracks().map(track=>({state:track.readyState,muted:track.muted}))}))));
 console.log('Browser errors:',errors);
 console.log((await page.locator('body').innerText()).slice(0,3000));
 await page.screenshot({path:`${output}/failure.png`,fullPage:true});
 throw error;
} finally {await browser.close();}
