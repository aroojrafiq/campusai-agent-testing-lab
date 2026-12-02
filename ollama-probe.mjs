const response = await fetch(
    "http://127.0.0.1:11434/api/chat",
    {
        method: "POST",

        headers: {
            "Content-Type": "application/json"
        },

        signal: AbortSignal.timeout(180000),

        body: JSON.stringify({
            model: "qwen3:1.7b",
            stream: false,
            think: false,

            messages: [
                {
                    role: "system",
                    content: "You are CampusAI, a university assistant. Use the available tool to retrieve requested timetable information. Do not invent student information."
                },
                {
                    role: "user",
                    content: "Show me the timetable for student STU-001."
                }
            ],

            tools: [
                {
                    type: "function",
                    function: {
                        name: "getTimetable",
                        description: "Retrieve a student's university timetable",
                        parameters: {
                            type: "object",
                            properties: {
                                studentId: {
                                    type: "string",
                                    description: "The student's unique ID"
                                }
                            },
                            required: ["studentId"]
                        }
                    }
                }
            ],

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

const result = await response.json();

console.log("====================================");
console.log(" CampusAI - Local AI Tool Selection");
console.log("====================================");

console.log("Model:", result.model);

console.log(
    "Model response:",
    JSON.stringify(result.message, null, 2)
);

console.log(
    "Inference duration:",
    (result.total_duration / 1e9).toFixed(2),
    "seconds"
);
