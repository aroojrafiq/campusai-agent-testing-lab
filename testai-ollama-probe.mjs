import assert from "node:assert/strict";

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
    TestAI,
    createProject,
    createMcp
} from "@testingai/testai";

import {
    claudeCode
} from "@testingai/testai/agents";


// Configure local AI gateway
process.env.ANTHROPIC_BASE_URL =
    "http://127.0.0.1:11434";

process.env.ANTHROPIC_AUTH_TOKEN = "ollama";
process.env.ANTHROPIC_API_KEY = "";
process.env.TESTAI_CLAUDE_TOKEN = "ollama";
process.env.CLAUDE_MODEL = "qwen3:1.7b";

process.env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = "1";


// Create isolated temporary workspace
const workspace = await mkdtemp(
    join(tmpdir(), "campusai-agent-")
);


// Create a TestAI mock MCP server
const campus = createMcp({
    id: "campus",
    tools: {}
});

campus.tools.getTimetable = ({ studentId }) => ({
    success: true,
    studentId,
    timetable: [
        "Monday - Software Quality Engineering",
        "Tuesday - Software Construction and Development"
    ]
});


let env;

try {

    console.log("====================================");
    console.log(" CampusAI - TestAI Agent Experiment");
    console.log("====================================");

    env = await TestAI.createTestingEnv({

        agent: claudeCode({
            model: "qwen3:1.7b",
            token: "ollama"
        }),

        project: createProject(workspace),

        mcp: [campus],

        queryTimeoutMs: 120000,

        queryMaxAttempts: 1
    });

    console.log("TestAI environment initialized.");
    console.log("Connecting to local AI model...");

    const start = performance.now();

    const result = await env.query(
        "Use the campus getTimetable MCP tool exactly once " +
        "with studentId STU-001. " +
        "Report the returned timetable. " +
        "Do not use filesystem or shell tools."
    );

    console.log("\nAgent result:");
    console.dir(result, { depth: 4 });

    console.log(
        "\nTool call count:",
        campus.tools.getTimetable.callCount
    );

    console.log(
        "Tool arguments:",
        JSON.stringify(
            campus.tools.getTimetable.calls,
            null,
            2
        )
    );

    campus.tools.getTimetable.toBeCalled(1);

    assert.deepEqual(
        campus.tools.getTimetable.calls[0],
        [{ studentId: "STU-001" }]
    );

    console.log("\nPASS: Correct AI tool invocation.");

    console.log(
        "Execution duration:",
        ((performance.now() - start) / 1000).toFixed(2),
        "seconds"
    );

} catch (error) {

    console.error("\nExperiment failed:");
    console.error(error);

    process.exitCode = 1;

} finally {

    if (env) {
        await env.dispose();
    }

    await rm(workspace, {
        recursive: true,
        force: true
    });
}
