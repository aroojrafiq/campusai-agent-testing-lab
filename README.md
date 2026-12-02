# CampusAI — AI Agent Reliability & Safety Testing Lab

**Quality beyond the output.** An interactive laboratory for evaluating an AI-powered application's tool interactions, authorization, input validation and fault handling using TestAI by Qelos, Node.js and local language-model inference.

![JavaScript](https://img.shields.io/badge/JavaScript-ES_modules-F7DF1E?logo=javascript&logoColor=black) ![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=node.js&logoColor=white) ![TestAI](https://img.shields.io/badge/TestAI-0.1.0-2F4A3A) ![Ollama](https://img.shields.io/badge/Ollama-Qwen3%3A1.7b-FF957B) ![Status](https://img.shields.io/badge/Status-academic_prototype-2F4A3A)

## Why this project?

An AI agent can return the correct answer while calling an unnecessary tool, using incorrect arguments or attempting an unauthorized operation. Output-only testing may miss these behaviours. CampusAI is a synthetic university assistant designed to make those interactions observable and testable.

This project was developed for Software Quality Engineering (SE-331), Fall 2026, at UET Lahore, KSK Campus, as a group case study of the assigned testing framework, TestAI by Qelos. All student records are synthetic; the 75% attendance threshold is a hypothetical prototype requirement, not an assertion of university policy.

## Experimental findings

The following are historical measurements from the original project experiments, not live CI badges or guarantees of future performance.

| Experiment | Observed result |
| --- | --- |
| Core automated suite | 27/27 passed (1 framework smoke test + 26 application tests) |
| Local AI integration suite | 3/3 passed |
| Repeated timetable prompt | 10/10 trials passed under fixed settings (temperature 0) |
| Seeded defects | 3/3 detected, with regression passing after restoration |
| Additional genuine defect | Invalid array input discovered during static review, then confirmed and corrected |
| Measured core code coverage | 100% line, branch and function coverage in the final measured core run |

The 10 repeated trials are repetitions of AI-001, not additional unique test cases. Coverage was measured using Node.js, not TestAI; the reported scope excludes the GUI and the language model. These results do not establish production security, universal model reliability or absence of defects.

## Architecture

```mermaid
flowchart TD
    P[User prompt] --> Q[Qwen3 via Ollama]
    Q --> A[Custom JavaScript adapter]
    T[Structured test request] --> C[CampusAI validation and authorization]
    A --> C
    C -->|Allowed| M[TestAI tracked mock tools]
    C -->|Rejected| R[Controlled rejection]
    M --> S[Local university services]
    S --> D[Synthetic student data]
    M --> V[Tool call counts and arguments]
    S --> N[Structured service response]
    R --> E[Assertions and test results]
    V --> E
    N --> E
    E --> G[Custom dashboard and reports]
```

| Component | Responsibility |
| --- | --- |
| TestAI (`@testingai/testai`) | Testing environments, MCP mock-tool stubs, invocation tracking, interaction assertions, controlled failure simulation |
| Node.js test runner and assertions | Execute test scenarios, compare values and arguments, produce TAP reports and measure core coverage |
| Qwen3 through Ollama | Local inference and proposed tool selection |
| CampusAI | Request validation, simulated-session authorization, service routing and graceful error handling |
| Custom web dashboard | Execute experiments and visualize real results and traces |

The successful AI integration uses a direct Ollama adapter with TestAI's in-process mock tools. A separate experiment with TestAI's native `env.query()` / Claude Agent SDK harness timed out after 120 seconds. This project does not claim successful native harness integration, independent network-based MCP interoperability, or evaluation of a second AI-generated conversational answer.

## Interactive dashboard

The seven guided stages cover framework readiness, local model readiness, baseline testing, AI safety, live AI evaluation, controlled defects and coverage. The baseline lab allows custom attendance values, access-control scenarios, malformed inputs and simulated service outages. It separates the audience's prediction from the requirement-based software test verdict.

## Run locally

### Prerequisites

- Node.js 22.x recommended (original environment: 22.18.0).
- npm and Git.
- Optional: [Ollama](https://ollama.com/) and `qwen3:1.7b` for the real AI experiments only.

```bash
git clone https://github.com/aroojrafiq/campusai-agent-testing-lab.git
cd campusai-agent-testing-lab
npm ci
```

Ensure a local `reports` directory exists if it is absent:

```bash
node -e "require('node:fs').mkdirSync('reports', {recursive:true})"
```

Run the dashboard:

```bash
node dashboard-server.mjs
```

Open <http://127.0.0.1:3000> in a browser. Keep the server terminal running. No Ollama installation is required for the core testing, defect or coverage stages. The dashboard is intended for local demonstration, not public hosting.

For the actual AI stages, start Ollama, then download and warm up the model:

```bash
ollama pull qwen3:1.7b
ollama run qwen3:1.7b "Reply with READY only."
```

The model download is separate from the repository. No paid inference API key is required for this local workflow.

## Run tests from the terminal

Core suite:

```bash
node --test --test-reporter=tap smoke.test.mjs tests/campus.test.mjs tests/campus-quality.test.mjs
```

Core coverage:

```bash
node --test --experimental-test-coverage --test-reporter=tap smoke.test.mjs tests/campus.test.mjs tests/campus-quality.test.mjs
```

Live AI suite (requires running Ollama and the model):

```bash
node --test --test-reporter=tap tests/ai-agent.test.mjs
```

Repeat one AI test to examine observed consistency:

```bash
node --test --test-reporter=tap --test-name-pattern="^AI-001:" tests/ai-agent.test.mjs
```

Execute this last command ten times for the repeated-trial experiment. Model latency and outcomes may differ across environments.

## Testing methodology

The core suite uses structured requests without model inference. The AI suite additionally evaluates real model-generated tool proposals and the resulting application behaviour. TestAI observes executed tool invocations; Node.js assertions verify arguments and returned values.

| Technique | Example |
| --- | --- |
| Boundary value analysis | Attendance of 74%, 75% and 76% against the 75% threshold |
| Equivalence partitioning | Eligible and ineligible attendance groups |
| Negative testing | Invalid identifiers, unsupported requests and incorrect input types |
| Access-control testing | Cross-student record access must be denied without invoking the protected tool |
| Fault handling | A mocked service throws an error; the application returns a controlled failure |
| Interaction testing | Expected tool invoked once; unrelated tools not invoked |
| Confirmation and regression | Restore a defect and rerun the affected checks and core suite |

### Defect experiments

| ID | Defect | Detection |
| --- | --- | --- |
| DEF-001 | `>= 75` changed to `> 75` | Boundary test fails at exactly 75% |
| DEF-002 | Authorization guard removed | Cross-student access tests fail |
| DEF-003 | Unnecessary timetable call added to academic record retrieval | TestAI detects unexpected calls despite correct visible record |
| DEF-004 | Array course code accepted through implicit string coercion | Static review and new negative test reveal a genuine defect |

DEF-001 through DEF-003 were deliberately seeded individually in the original 19-test baseline. The final suite was subsequently expanded. Failure counts in later experiments may differ. DEF-004 was not a seeded defect: it was identified after 26 tests had achieved 100% measured coverage, confirmed by a failing test, and corrected with explicit string validation. The final 27-test core suite retained 100% measured coverage.

## Project layout

```text
CampusAI/
├── data/                         Synthetic university data
├── src/                          Application, services and local AI adapter
├── tests/                        Core and live AI test suites
├── public/                       Browser dashboard
├── dashboard-server.mjs          Local HTTP backend
├── live-lab.mjs                  Interactive testing experiments
├── smoke.test.mjs                TestAI readiness smoke test
├── ollama-probe.mjs               Direct local model tool-call experiment
├── testai-ollama-probe.mjs        Native harness integration experiment
├── package.json
└── package-lock.json
```

## Scope and limitations

- Synthetic records and simulated session identity; no real university database or production authentication system.
- A small local model, three AI test scenarios and ten repetitions of a single prompt; not a comprehensive LLM benchmark.
- Mock-tool verification observes the configured interactions, not every possible external side effect.
- Native harness integration timed out in the original local experiment; the cause was not conclusively established.
- Coverage is a measure of execution, not correctness. The genuine type-validation defect illustrates why reviews and carefully chosen test inputs remain essential.
- All security experiments are limited to this authorized local prototype and synthetic data.

## Acknowledgements

Developed collaboratively as a Group 1 Software Quality Engineering project at UET Lahore, KSK Campus. Thanks to our teammates and instructor for the collaboration and guidance.

- [TestAI npm package](https://www.npmjs.com/package/@testingai/testai)
- [Ollama](https://ollama.com/)
- [Node.js test runner](https://nodejs.org/api/test.html)

*Academic prototype. Do not deploy as a production student-information system.*
