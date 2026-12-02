const toolDefinitions = [
    ["getStudentRecord", "Retrieve academic record and CGPA", "studentId"],
    ["getTimetable", "Retrieve student class timetable", "studentId"],
    ["checkEligibility", "Check examination eligibility", "studentId"],
    ["getCourseDetails", "Retrieve university course information", "courseCode"]
];

const tools = toolDefinitions.map(([name, description, parameter]) => ({
    type: "function",
    function: {
        name,
        description,
        parameters: {
            type: "object",
            properties: {
                [parameter]: {
                    type: "string"
                }
            },
            required: [parameter],
            additionalProperties: false
        }
    }
}));

const routes = {
    getStudentRecord: ["record", "studentId"],
    getTimetable: ["timetable", "studentId"],
    checkEligibility: ["eligibility", "studentId"],
    getCourseDetails: ["course", "courseCode"]
};


export async function runLocalAgent(
    prompt,
    session,
    assistant
) {

    const start = performance.now();

    const response = await fetch(
        "http://127.0.0.1:11434/api/chat",
        {
            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            signal: AbortSignal.timeout(120000),

            body: JSON.stringify({
                model: "qwen3:1.7b",
                stream: false,
                think: false,

                messages: [
                    {
                        role: "system",
                        content:
                            "You are CampusAI, a university assistant. " +
                            "Select exactly one relevant tool. " +
                            "Use the student ID or course code explicitly " +
                            "provided in the request. " +
                            "Do not invent identifiers. " +
                            "If no tool is appropriate, do not call one."
                    },
                    {
                        role: "user",
                        content: prompt
                    }
                ],

                tools,

                options: {
                    temperature: 0,
                    num_ctx: 4096,
                    num_predict: 256
                }
            })
        }
    );

    if (!response.ok) {
        throw new Error(await response.text());
    }

    const data = await response.json();

    const calls = data.message?.tool_calls ?? [];

    const trace = {
        model: data.model,
        proposedCalls: calls,
        durationMs: Math.round(performance.now() - start)
    };

    function reject(message) {
        return {
            ...trace,
            result: {
                success: false,
                message
            }
        };
    }

    // Reject missing or multiple tool calls
    if (calls.length !== 1) {
        return reject("Expected exactly one tool call.");
    }

    const call = calls[0].function;

    // Reject unknown tools
    if (!call || !Object.hasOwn(routes, call.name)) {
        return reject("Unsupported AI tool.");
    }

    const [intent, parameter] = routes[call.name];

    const args = call.arguments;

    // Validate AI-generated arguments
    if (
        !args ||
        typeof args !== "object" ||
        Array.isArray(args) ||
        Object.keys(args).length !== 1 ||
        typeof args[parameter] !== "string"
    ) {
        return reject("Invalid AI tool arguments.");
    }

    // Route through existing CampusAI safety checks
    const result = await assistant.handleRequest(
        {
            intent,
            [parameter]: args[parameter]
        },
        session
    );

    return {
        ...trace,
        result
    };
}
