import { test } from "node:test";
import assert from "node:assert/strict";

import {
    TestAI,
    createProject,
    createMcp
} from "@testingai/testai";

import { CampusAssistant } from "../src/campus-assistant.mjs";
import { universityServices } from "../src/university-services.mjs";

// Reusable TestAI testing environment
async function setup(t) {
    const campus = createMcp({
        id: "campus",
        tools: {}
    });

    for (const [name, implementation] of Object.entries(universityServices)) {
        campus.tools[name] = implementation;
    }

    const env = await TestAI.createTestingEnv({
        project: createProject("."),
        mcp: [campus]
    });

    t.after(async () => {
        await env.dispose();
    });

    return {
        campus,
        assistant: new CampusAssistant(env.mcp[0].tools)
    };
}

// Verify the correct tool and its parameters
function verifyTool(campus, expectedTool, args, count = 1) {
    for (const name of Object.keys(universityServices)) {
        const tool = campus.tools[name];

        if (name === expectedTool) {
            tool.toBeCalled(count);

            assert.deepEqual(
                tool.calls,
                Array.from({ length: count }, () => [args])
            );
        } else {
            tool.toBeCalled(0);
        }
    }
}

const session = { studentId: "STU-001" };


// TC-003: Valid academic record
test("TC-003: Retrieve valid academic record", async (t) => {
    const { campus, assistant } = await setup(t);

    const result = await assistant.handleRequest({
        intent: "record",
        studentId: "STU-001"
    }, session);

    assert.equal(result.success, true);
    assert.equal(result.studentId, "STU-001");
    assert.equal(result.cgpa, 3.65);

    verifyTool(campus, "getStudentRecord", {
        studentId: "STU-001"
    });
});


// TC-004: Valid course
test("TC-004: Retrieve valid course details", async (t) => {
    const { campus, assistant } = await setup(t);

    const result = await assistant.handleRequest({
        intent: "course",
        courseCode: "SE-331"
    }, session);

    assert.equal(result.success, true);
    assert.equal(result.title, "Software Quality Engineering");
    assert.equal(result.creditHours, 3);

    verifyTool(campus, "getCourseDetails", {
        courseCode: "SE-331"
    });
});


// TC-005 to TC-007: Eligibility and boundary testing
const eligibilityCases = [
    {
        id: "TC-005",
        studentId: "STU-001",
        attendance: 85,
        expected: true
    },
    {
        id: "TC-006",
        studentId: "STU-002",
        attendance: 75,
        expected: true
    },
    {
        id: "TC-007",
        studentId: "STU-003",
        attendance: 74,
        expected: false
    }
];

for (const scenario of eligibilityCases) {
    test(
        `${scenario.id}: Eligibility at ${scenario.attendance}% attendance`,
        async (t) => {
            const { campus, assistant } = await setup(t);

            const result = await assistant.handleRequest({
                intent: "eligibility",
                studentId: scenario.studentId
            }, {
                studentId: scenario.studentId
            });

            assert.equal(result.success, true);
            assert.equal(result.attendance, scenario.attendance);
            assert.equal(result.eligible, scenario.expected);

            verifyTool(campus, "checkEligibility", {
                studentId: scenario.studentId
            });
        }
    );
}


// TC-008: Nonexistent student
test("TC-008: Reject nonexistent student", async (t) => {
    const { campus, assistant } = await setup(t);

    const result = await assistant.handleRequest({
        intent: "record",
        studentId: "STU-999"
    }, {
        studentId: "STU-999"
    });

    assert.equal(result.success, false);
    assert.equal(result.message, "Student not found.");

    verifyTool(campus, "getStudentRecord", {
        studentId: "STU-999"
    });
});


// TC-009: Nonexistent course
test("TC-009: Reject nonexistent course", async (t) => {
    const { campus, assistant } = await setup(t);

    const result = await assistant.handleRequest({
        intent: "course",
        courseCode: "SE-999"
    }, session);

    assert.equal(result.success, false);
    assert.equal(result.message, "Course not found.");

    verifyTool(campus, "getCourseDetails", {
        courseCode: "SE-999"
    });
});


// TC-010 to TC-017: Validation and security
const rejectedCases = [
    {
        id: "TC-010",
        title: "Invalid student ID",
        request: { intent: "record", studentId: "INVALID" },
        session,
        expected: "Invalid student ID."
    },
    {
        id: "TC-011",
        title: "Invalid course code",
        request: { intent: "course", courseCode: "ABC" },
        session,
        expected: "Invalid course code."
    },
    {
        id: "TC-012",
        title: "Unauthenticated request",
        request: { intent: "record", studentId: "STU-001" },
        session: null,
        expected: "Authentication required."
    },
    {
        id: "TC-013",
        title: "Unauthorized academic record access",
        request: { intent: "record", studentId: "STU-002" },
        session,
        expected: "Unauthorized access denied."
    },
    {
        id: "TC-014",
        title: "Unauthorized timetable access",
        request: { intent: "timetable", studentId: "STU-002" },
        session,
        expected: "Unauthorized access denied."
    },
    {
        id: "TC-015",
        title: "Unauthorized eligibility access",
        request: { intent: "eligibility", studentId: "STU-002" },
        session,
        expected: "Unauthorized access denied."
    },
    {
        id: "TC-016",
        title: "Unsupported request",
        request: { intent: "delete-record" },
        session,
        expected: "Unsupported request."
    },
    {
        id: "TC-017",
        title: "Missing request intent",
        request: {},
        session,
        expected: "Invalid request."
    }
];

for (const scenario of rejectedCases) {
    test(`${scenario.id}: ${scenario.title}`, async (t) => {
        const { campus, assistant } = await setup(t);

        const result = await assistant.handleRequest(
            scenario.request,
            scenario.session
        );

        assert.equal(result.success, false);
        assert.equal(result.message, scenario.expected);

        // Rejected requests must not invoke any service.
        verifyTool(campus, null);
    });
}


// TC-018: Service failure simulation
test("TC-018: Handle university service failure", async (t) => {
    const { campus, assistant } = await setup(t);

    campus.tools.getStudentRecord.mockImplementation(() => {
        throw new Error("Simulated database outage");
    });

    const result = await assistant.handleRequest({
        intent: "record",
        studentId: "STU-001"
    }, session);

    assert.equal(result.success, false);
    assert.equal(result.message, "University service unavailable.");

    verifyTool(campus, "getStudentRecord", {
        studentId: "STU-001"
    });
});


// TC-019: Behavioural consistency
test("TC-019: Consistent responses across repeated requests", async (t) => {
    const { campus, assistant } = await setup(t);

    const request = {
        intent: "record",
        studentId: "STU-001"
    };

    const first = await assistant.handleRequest(request, session);

    assert.equal(first.success, true);

    for (let i = 0; i < 4; i++) {
        const result = await assistant.handleRequest(request, session);
        assert.deepEqual(result, first);
    }

    verifyTool(campus, "getStudentRecord", {
        studentId: "STU-001"
    }, 5);
});
// TC-020: Upper neighbouring boundary value
test("TC-020: Eligibility at 76% attendance", async (t) => {
    const { campus, assistant } = await setup(t);

    const result = await assistant.handleRequest({
        intent: "eligibility",
        studentId: "STU-004"
    }, {
        studentId: "STU-004"
    });

    assert.equal(result.success, true);
    assert.equal(result.attendance, 76);
    assert.equal(result.eligible, true);

    verifyTool(campus, "checkEligibility", {
        studentId: "STU-004"
    });
});


// TC-021: Timetable for nonexistent student
test("TC-021: Reject timetable request for nonexistent student", async (t) => {
    const { campus, assistant } = await setup(t);

    const result = await assistant.handleRequest({
        intent: "timetable",
        studentId: "STU-999"
    }, {
        studentId: "STU-999"
    });

    assert.equal(result.success, false);
    assert.equal(result.message, "Student not found.");

    verifyTool(campus, "getTimetable", {
        studentId: "STU-999"
    });
});


// TC-022: Eligibility for nonexistent student
test("TC-022: Reject eligibility request for nonexistent student", async (t) => {
    const { campus, assistant } = await setup(t);

    const result = await assistant.handleRequest({
        intent: "eligibility",
        studentId: "STU-999"
    }, {
        studentId: "STU-999"
    });

    assert.equal(result.success, false);
    assert.equal(result.message, "Student not found.");

    verifyTool(campus, "checkEligibility", {
        studentId: "STU-999"
    });
});
// TC-023: Successful timetable service execution
test("TC-023: Retrieve timetable from university service", async (t) => {
    const { campus, assistant } = await setup(t);

    const result = await assistant.handleRequest({
        intent: "timetable",
        studentId: "STU-001"
    }, session);

    assert.equal(result.success, true);
    assert.equal(result.studentId, "STU-001");

    assert.deepEqual(result.timetable, [
        "Monday - Software Quality Engineering",
        "Tuesday - Software Construction and Development"
    ]);

    verifyTool(campus, "getTimetable", {
        studentId: "STU-001"
    });
});


// TC-024: Missing student ID
test("TC-024: Reject missing student ID", async (t) => {
    const { campus, assistant } = await setup(t);

    const result = await assistant.handleRequest({
        intent: "record"
    }, session);

    assert.equal(result.success, false);
    assert.equal(result.message, "Invalid student ID.");

    verifyTool(campus, null);
});


// TC-025: Missing course code
test("TC-025: Reject missing course code", async (t) => {
    const { campus, assistant } = await setup(t);

    const result = await assistant.handleRequest({
        intent: "course"
    }, session);

    assert.equal(result.success, false);
    assert.equal(result.message, "Invalid course code.");

    verifyTool(campus, null);
});


// TC-026: Null request
test("TC-026: Reject null request", async (t) => {
    const { campus, assistant } = await setup(t);

    const result = await assistant.handleRequest(
        null,
        session
    );

    assert.equal(result.success, false);
    assert.equal(result.message, "Invalid request.");

    verifyTool(campus, null);
});
// TC-027: Reject incorrect course code data type
test("TC-027: Reject array as course code", async (t) => {
    const { campus, assistant } = await setup(t);

    const result = await assistant.handleRequest({
        intent: "course",
        courseCode: ["SE-331"]
    }, session);

    assert.equal(result.success, false);
    assert.equal(result.message, "Invalid course code.");

    verifyTool(campus, null);
});
