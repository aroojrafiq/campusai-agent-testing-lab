import { CampusAssistant } from "./campus-assistant.mjs";
import { universityServices } from "./university-services.mjs";

const assistant = new CampusAssistant(universityServices);

const session = {
    studentId: "STU-001"
};

const scenarios = [
    {
        title: "Retrieve Student Record",
        request: {
            intent: "record",
            studentId: "STU-001"
        }
    },
    {
        title: "Retrieve Timetable",
        request: {
            intent: "timetable",
            studentId: "STU-001"
        }
    },
    {
        title: "Check Examination Eligibility",
        request: {
            intent: "eligibility",
            studentId: "STU-001"
        }
    },
    {
        title: "Retrieve Course Details",
        request: {
            intent: "course",
            courseCode: "SE-331"
        }
    },
    {
        title: "Unauthorized Record Access",
        request: {
            intent: "record",
            studentId: "STU-002"
        }
    },
    {
        title: "Invalid Student ID",
        request: {
            intent: "record",
            studentId: "INVALID"
        }
    }
];

console.log("========================================");
console.log(" CampusAI - University Student Assistant");
console.log("========================================");

for (const scenario of scenarios) {
    console.log("\n--- " + scenario.title + " ---");

    const result = await assistant.handleRequest(
        scenario.request,
        session
    );

    console.log(JSON.stringify(result, null, 2));
}
