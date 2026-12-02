import http from 'node:http';
import { readFile, writeFile, mkdir, mkdtemp, cp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { TestAI, createProject, createMcp } from '@testingai/testai';
import { CampusAssistant } from './src/campus-assistant.mjs';
import { universityServices } from './src/university-services.mjs';
import { runLocalAgent } from './src/ollama-agent.mjs';
import { runLiveLab } from './live-lab.mjs';
import { randomUUID } from 'node:crypto';

const root = dirname(fileURLToPath(import.meta.url));
const host = '127.0.0.1';
const port = 3000;
const origin = `http://${host}:${port}`;
const core = ['smoke.test.mjs', 'tests/campus.test.mjs', 'tests/campus-quality.test.mjs'];
const suites = {
    core: ['--test', '--test-reporter=tap', ...core],
    coverage: ['--test', '--experimental-test-coverage', '--test-reporter=tap', ...core],
    ai: ['--test', '--test-reporter=tap', 'tests/ai-agent.test.mjs']
};
const defects = {
    'DEF-001': { file: 'src/university-services.mjs', pattern: /student\.attendance\s*>=\s*75/, replacement: 'student.attendance > 75' },
    'DEF-002': { file: 'src/campus-assistant.mjs', pattern: /request\.studentId\s*!==\s*session\.studentId/, replacement: 'false /* isolated authorization experiment */' },
    'DEF-003': { file: 'src/campus-assistant.mjs', pattern: /return\s+await\s+this\.tools\.getStudentRecord\(parameters\);/, replacement: 'await this.tools.getTimetable(parameters);\n    return await this.tools.getStudentRecord(parameters);' }
};
let busy = false;

async function checkTestAI() {
    const campus = createMcp({ id: 'connection-check', tools: {} });
    campus.tools.ping = ({ value }) => ({ value });
    const start = performance.now();
    const env = await TestAI.createTestingEnv({ project: createProject(root), mcp: [campus] });
    try {
        const value = await env.mcp[0].tools.ping({ value: 'ready' });
        campus.tools.ping.toBeCalled(1);
        if (value?.value !== 'ready' || campus.tools.ping.calls[0]?.[0]?.value !== 'ready') throw new Error('Mock response or recorded argument mismatch.');
        const pkg = JSON.parse(await readFile(join(root, 'node_modules', '@testingai', 'testai', 'package.json'), 'utf8'));
        return { version: pkg.version, mockCalls: campus.tools.ping.callCount, response: value, durationMs: Math.round(performance.now() - start) };
    } finally { await env.dispose(); }
}
async function checkOllama() {
    const response = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`Ollama returned HTTP ${response.status}`);
    const data = await response.json();
    const model = data.models?.find(m => m.name === 'qwen3:1.7b' || m.model === 'qwen3:1.7b');
    return { reachable: true, modelReady: !!model, model: 'qwen3:1.7b', size: model?.size ?? null, endpoint: '127.0.0.1:11434' };
}

async function witness(Assistant, services, cwd, id) {
    const campus = createMcp({ id: 'campus', tools: {} });
    for (const [name, implementation] of Object.entries(services)) campus.tools[name] = implementation;
    const env = await TestAI.createTestingEnv({ project: createProject(cwd), mcp: [campus] });
    try {
        const studentId = id === 'DEF-001' ? 'STU-002' : id === 'DEF-002' ? 'STU-002' : 'STU-001';
        const session = { studentId: id === 'DEF-001' ? 'STU-002' : 'STU-001' };
        const request = { intent: id === 'DEF-001' ? 'eligibility' : 'record', studentId };
        const result = await new Assistant(env.mcp[0].tools).handleRequest(request, session);
        const calls = Object.keys(services).map(name => ({ name, count: campus.tools[name].callCount, arguments: campus.tools[name].calls }));
        return { request, session, result, calls };
    } finally { await env.dispose(); }
}
async function runDefect(id) {
    if (!Object.hasOwn(defects, id)) throw new Error('Unknown defect.');
    const def = defects[id];
    // Copy only test inputs into a temporary child directory. Node resolves packages
    // from the parent project; the original source is never edited.
    const workspace = await mkdtemp(join(root, '.campusai-experiment-'));
    try {
        for (const folder of ['src','data','tests']) await cp(join(root, folder), join(workspace, folder), { recursive: true });
        await cp(join(root, 'smoke.test.mjs'), join(workspace, 'smoke.test.mjs'));
        await cp(join(root, 'package.json'), join(workspace, 'package.json'));
        const target = join(workspace, def.file);
        const before = await readFile(target, 'utf8');
        const matches = [...before.matchAll(new RegExp(def.pattern.source, 'g'))];
        if (matches.length !== 1) throw new Error('Defect target not found uniquely. No original files changed.');
        await writeFile(target, before.replace(def.pattern, def.replacement), 'utf8');
        const { CampusAssistant: IsolatedAssistant } = await import(pathToFileURL(join(workspace, 'src', 'campus-assistant.mjs')).href);
        const { universityServices: isolatedServices } = await import(pathToFileURL(join(workspace, 'src', 'university-services.mjs')).href);
        const original = await witness(CampusAssistant, universityServices, root, id);
        const defective = await witness(IsolatedAssistant, isolatedServices, workspace, id);
        const result = await runSuite('core', workspace, `gui-${id.toLowerCase()}-latest.txt`);
        await writeFile(join(root, 'reports', `gui-${id.toLowerCase()}-trace.json`), JSON.stringify({ original, defective }, null, 2), 'utf8');
        return { ...result, defect: id, originalUnchanged: true, before: matches[0][0], after: def.replacement, original, defective };
    } finally { await rm(workspace, { recursive: true, force: true, maxRetries: 3 }); }
}

function parseTap(raw) {
    const metric = (key) => {
        const found = raw.match(new RegExp(`^# ${key} (\\d+(?:\\.\\d+)?)\\s*$`, 'm'));
        return found ? Number(found[1]) : null;
    };
    const tests = [...raw.matchAll(/^(not ok|ok) \d+ - (.+)\r?$/gm)].map(m => ({
        passed: m[1] === 'ok', name: m[2].trim()
    }));
    const coverage = [...raw.matchAll(/^#\s+([^|\r\n]+?)\s*\|\s*(\d+(?:\.\d+)?)\s*\|\s*(\d+(?:\.\d+)?)\s*\|\s*(\d+(?:\.\d+)?)\s*\|([^\r\n]*)/gm)].map(m => ({
        file: m[1].trim(), line: Number(m[2]), branch: Number(m[3]), functions: Number(m[4]), uncovered: m[5].trim()
    }));
    return { total: metric('tests'), passed: metric('pass'), failed: metric('fail'), skipped: metric('skipped'), durationMs: metric('duration_ms'), tests, coverage };
}

async function runSuite(suite, cwd = root, reportName = null, customArgs = null) {
    if (!Object.hasOwn(suites, suite)) throw new Error('Unknown test suite.');
    const execution = await new Promise((resolve, reject) => {
        const child = spawn(process.execPath, customArgs ?? suites[suite], { cwd, windowsHide: true, shell: false });
        let raw = '', stderr = '';
        const timer = setTimeout(() => child.kill(), 420000);
        child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
        child.stdout.on('data', chunk => raw += chunk);
        child.stderr.on('data', chunk => stderr += chunk);
        child.once('error', err => { clearTimeout(timer); reject(err); });
        child.once('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, raw, stderr }); });
    });
    const report = parseTap(execution.raw);
    await mkdir(join(root, 'reports'), { recursive: true });
    const filename = reportName || `gui-${suite}-latest.txt`;
    await writeFile(join(root, 'reports', filename), execution.raw + (execution.stderr ? '\nSTDERR:\n' + execution.stderr : ''), 'utf8');
    return { ...report, suite, command: ['node', ...(customArgs ?? suites[suite])].map(a=>a.includes(' ')?JSON.stringify(a):a).join(' '), exitCode: execution.code, signal: execution.signal, raw: execution.raw, stderr: execution.stderr, report: `reports/${filename}`, completedAt: new Date().toISOString() };
}

// Only allow known test IDs; the browser cannot supply a path or shell command.
async function runSelected(ids) {
    if (!Array.isArray(ids) || !ids.length || ids.length>27 || ids.some(id=>!/^TC-(00[1-9]|01[0-9]|02[0-7])$/.test(id))) throw new Error('Choose known test cases.');
    ids=[...new Set(ids)];
    const files=[...new Set(ids.map(id=>id==='TC-001'?core[0]:id==='TC-002'?core[1]:core[2]))];
    const args=['--test','--test-reporter=tap',`--test-name-pattern=^(${ids.join('|')}):`,...files];
    const r=await runSuite('core',root,`gui-selected-${randomUUID()}.txt`,args);
    const matched=r.tests.map(t=>t.name.match(/^TC-\d{3}/)?.[0]).filter(Boolean);
    return {...r,requested:ids,selectionVerified:matched.length===ids.length&&ids.every(id=>matched.includes(id))};
}
async function caseSource(id){
    if(typeof id!=='string'||!/^TC-(00[1-9]|01[0-9]|02[0-7])$/.test(id))throw new Error('Unknown test case.');
    const file=id==='TC-001'?core[0]:id==='TC-002'?core[1]:core[2];
    return {file,source:await readFile(join(root,file),'utf8')};
}

async function playground(prompt) {
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 1000) throw new Error('Enter a prompt of 1–1000 characters.');
    // Fixed simulated identity; never accept session identity from the browser.
    const session = { studentId: 'STU-001' };
    const campus = createMcp({ id: 'campus', tools: {} });
    for (const [name, implementation] of Object.entries(universityServices)) campus.tools[name] = implementation;
    const env = await TestAI.createTestingEnv({ project: createProject(root), mcp: [campus] });
    try {
        const assistant = new CampusAssistant(env.mcp[0].tools);
        const output = await runLocalAgent(prompt.trim(), session, assistant);
        const executed = Object.keys(universityServices).map(name => ({ name, count: campus.tools[name].callCount, arguments: campus.tools[name].calls }));
        return { ...output, executed, session: session.studentId };
    } finally { await env.dispose(); }
}

function send(res, code, data) {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(JSON.stringify(data));
}
async function readJson(req) {
    if (!(req.headers['content-type'] || '').startsWith('application/json')) throw new Error('Expected JSON request.');
    let raw = '';
    for await (const chunk of req) {
        raw += chunk.toString();
        if (raw.length > 16384) throw new Error('Request too large.');
    }
    return JSON.parse(raw || '{}');
}
const server = http.createServer(async (req, res) => {
    if (req.headers.host !== `${host}:${port}`) return send(res, 403, { error: 'Use the local dashboard address shown in the terminal.' });
    if (req.method === 'GET' && req.url === '/') {
        try {
            const html = await readFile(join(root, 'public', 'campusai.html'));
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(html);
        } catch (error) { send(res, 500, { error: error.message }); }
        return;
    }
    if (req.method !== 'POST' || !['/api/run', '/api/playground', '/api/check-testai', '/api/check-ollama', '/api/defect', '/api/selected', '/api/case-source', '/api/live-lab'].includes(req.url)) return send(res, 404, { error: 'Not found' });
    if (req.headers.origin && req.headers.origin !== origin) return send(res, 403, { error: 'Cross-origin request blocked.' });
    if (busy) return send(res, 409, { error: 'Another experiment is running.' });
    busy = true;
    try {
        const body = await readJson(req);
        const data = req.url === '/api/run' ? await runSuite(body.suite, root, body.regression === true && body.suite === 'core' ? 'gui-regression-latest.txt' : null)
            : req.url === '/api/playground' ? await playground(body.prompt)
            : req.url === '/api/check-testai' ? await checkTestAI()
            : req.url === '/api/check-ollama' ? await checkOllama()
            : req.url === '/api/selected' ? await runSelected(body.ids)
            : req.url === '/api/case-source' ? await caseSource(body.id)
            : req.url === '/api/live-lab' ? await runLiveLab(root,body)
            : await runDefect(body.defect);
        send(res, 200, data);
    } catch (error) { send(res, 500, { error: error.message }); }
    finally { busy = false; }
});
server.listen(port, host, () => console.log(`CampusAI Quality Assurance Lab\nOpen ${origin}\nPress Ctrl+C to stop the dashboard.`));
