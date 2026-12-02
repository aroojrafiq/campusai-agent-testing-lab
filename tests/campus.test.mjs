import { test } from "node:test";
import assert from "node:assert/strict";

import {
    TestAI,
    createProject,
    createMcp
} from "@testingai/testai";

import { CampusAssistant } from "../src/campus-assistant.mjs";

test("TC-002: CampusAI calls the correct timetable tool", async () => {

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

    const env = await TestAI.createTestingEnv({
        project: createProject("."),
        mcp: [campus]
    });

    try {
        const assistant = new CampusAssistant(
            env.mcp[0].tools
        );

        const result = await assistant.handleRequest({
    intent: "timetable",
    studentId: "STU-001"
}, {
    studentId: "STU-001"
});

        campus.tools.getTimetable.toBeCalled(1);

        assert.deepEqual(
            campus.tools.getTimetable.calls[0],
            [{ studentId: "STU-001" }]
        );

        assert.equal(result.success, true);
        assert.equal(result.timetable.length, 2);

        console.log("Tool call count:", campus.tools.getTimetable.callCount);
        console.log("Tool arguments:", campus.tools.getTimetable.calls);
        console.log("Service response:", result);

    } finally {
        await env.dispose();
    }
});
