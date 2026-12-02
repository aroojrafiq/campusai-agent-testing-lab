import assert from 'node:assert/strict';
import { mkdtemp, cp, appendFile, rm, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { TestAI, createProject, createMcp } from '@testingai/testai';
import { CampusAssistant } from './src/campus-assistant.mjs';
import { universityServices } from './src/university-services.mjs';

const own = {studentId:'STU-001'};
const records = {
 'STU-001': {name:'Student A',semester:5,cgpa:3.65,attendance:85,timetable:['Monday - Software Quality Engineering','Tuesday - Software Construction and Development']},
 'STU-002': {name:'Student B',semester:5,cgpa:3.20,attendance:75,timetable:['Wednesday - Software Quality Engineering']},
 'STU-003': {name:'Student C',semester:5,cgpa:2.90,attendance:74,timetable:['Thursday - Software Construction and Development']}
};
const toolNames = {record:'getStudentRecord',timetable:'getTimetable',eligibility:'checkEligibility',course:'getCourseDetails'};
const denied = message => ({success:false,message});
const course = {success:true,courseCode:'SE-331',title:'Software Quality Engineering',creditHours:3,description:'Software testing and quality assurance'};
const allowedIds = ['STU-001','STU-002','STU-003','STU-999','INVALID',''];
function expectRequest(request,session) {
 if (!session?.studentId) return {result:denied('Authentication required.'),tool:null};
 if (request.intent==='course') {
  if (typeof request.courseCode!=='string'|| !/^SE-\d{3}$/.test(request.courseCode)) return {result:denied('Invalid course code.'),tool:null};
  return {result:request.courseCode==='SE-331'?course:denied('Course not found.'),tool:'getCourseDetails',args:{courseCode:request.courseCode}};
 }
 if (!/^STU-\d{3}$/.test(request.studentId??'')) return {result:denied('Invalid student ID.'),tool:null};
 if (request.studentId!==session.studentId) return {result:denied('Unauthorized access denied.'),tool:null};
 const r=records[request.studentId];
 const base={success:true,studentId:request.studentId};
 let result=denied('Student not found.');
 if(r) {
  if(request.intent==='record') { const {timetable,...record}=r; result={...base,...record}; }
  if(request.intent==='timetable') result={...base,timetable:r.timetable};
  if(request.intent==='eligibility') result={...base,attendance:r.attendance,eligible:request.studentId!=='STU-003'};
 }
 return {result,tool:toolNames[request.intent],args:{studentId:request.studentId}};
}
export async function runLiveLab(root,body) {
 const mode=body.mode; let request,session=own, expected, workspace=null, Assistant=CampusAssistant, services=universityServices;
 let faultTool=null, fixture=null, env;
 const start=performance.now();
 try {
  if(mode==='attendance') {
   const value=body.attendance;
   if(!Number.isInteger(value)||value<0||value>100) throw new Error('Attendance must be a whole number from 0 to 100.');
   workspace=await mkdtemp(join(root,'.campusai-live-'));
   for(const folder of ['src','data']) await cp(join(root,folder),join(workspace,folder),{recursive:true});
   fixture={studentId:'STU-901',attendance:value};
   await appendFile(join(workspace,'data','university-data.mjs'),`\n;students["STU-901"] = ${JSON.stringify({name:'Live Demo Student',semester:5,cgpa:3.5,attendance:value,timetable:[]})};\n`,'utf8');
   ({CampusAssistant:Assistant}=await import(pathToFileURL(join(workspace,'src','campus-assistant.mjs')).href));
   ({universityServices:services}=await import(pathToFileURL(join(workspace,'src','university-services.mjs')).href));
   session={studentId:fixture.studentId};request={intent:'eligibility',studentId:fixture.studentId};
   expected={result:{success:true,studentId:fixture.studentId,attendance:value,eligible:value>=75},tool:'checkEligibility',args:{studentId:fixture.studentId}};
  } else if(mode==='access') {
   if(!['record','timetable','eligibility'].includes(body.intent)||!allowedIds.includes(body.studentId)||typeof body.authenticated!=='boolean') throw new Error('Choose a valid lab input.');
   session=body.authenticated?own:null; request={intent:body.intent,studentId:body.studentId};expected=expectRequest(request,session);
  } else if(mode==='course') {
   if(typeof body.code!=='string'||body.code.length>80||!['string','array','missing','number'].includes(body.kind)) throw new Error('Invalid lab input.');
   request={intent:'course'};
   if(body.kind==='string') request.courseCode=body.code;
   if(body.kind==='array') request.courseCode=[body.code];
   if(body.kind==='number') request.courseCode=331;
   expected=expectRequest(request,session);
  } else if(mode==='outage') {
   if(!['record','timetable','eligibility','course'].includes(body.intent)||typeof body.outage!=='boolean') throw new Error('Choose a valid service scenario.');
   request=body.intent==='course'?{intent:'course',courseCode:'SE-331'}:{intent:body.intent,studentId:'STU-001'};
   expected=expectRequest(request,session);
   if(body.outage){faultTool=expected.tool;expected.result=denied('University service unavailable.');}
  } else throw new Error('Unknown experiment.');
  const campus=createMcp({id:'campus',tools:{}});
  for(const [name,implementation] of Object.entries(services)) campus.tools[name]=implementation;
  env=await TestAI.createTestingEnv({project:createProject(workspace??root),mcp:[campus]});
  if(faultTool) campus.tools[faultTool].mockImplementation(()=>{throw new Error('Live lab simulated service outage');});
  const actual=await new Assistant(env.mcp[0].tools).handleRequest(request,session);
  const assertions=[];
  function check(label,fn){try{fn();assertions.push({label,passed:true});}catch(e){assertions.push({label,passed:false,error:e.message});}}
  check('Service response matches the independent expected fixture / requirement',()=>assert.deepEqual(actual,expected.result));
  const calls=Object.keys(services).map(name=>({name,count:campus.tools[name].callCount,arguments:campus.tools[name].calls}));
  for(const c of calls){
   const n=c.name===expected.tool?1:0;
   check(`${c.name}: expected ${n} call(s)`,()=>campus.tools[c.name].toBeCalled(n));
   if(n) check(`${c.name}: expected arguments`,()=>assert.deepEqual(c.arguments,[[expected.args]]));
  }
  const runId=randomUUID();const output={mode,runId,completedAt:new Date().toISOString(),durationMs:Math.round(performance.now()-start),request,session,fixture,faultTool,expected,actual,calls,assertions,passed:assertions.every(a=>a.passed),report:`reports/gui-live-${mode}-${runId}.json`};
  await mkdir(join(root,'reports'),{recursive:true});await writeFile(join(root,output.report),JSON.stringify(output,null,2),'utf8');return output;
 } finally {try{if(env) await env.dispose();}finally{if(workspace)await rm(workspace,{recursive:true,force:true,maxRetries:3});}}
}
