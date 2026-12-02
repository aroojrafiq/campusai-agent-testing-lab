export class CampusAssistant {
    constructor(tools) {
        this.tools = tools;
    }

    async handleRequest(request, session) {

        if (!session?.studentId) {
            return {
                success: false,
                message: "Authentication required."
            };
        }

        if (!request?.intent) {
            return {
                success: false,
                message: "Invalid request."
            };
        }

        try {

            if (request.intent === "course") {
                if (
    typeof request.courseCode !== "string" ||
    !/^SE-\d{3}$/.test(request.courseCode)
) {
                    return {
                        success: false,
                        message: "Invalid course code."
                    };
                }

                return await this.tools.getCourseDetails({
                    courseCode: request.courseCode
                });
            }

            if (!["record", "timetable", "eligibility"].includes(request.intent)) {
                return {
                    success: false,
                    message: "Unsupported request."
                };
            }

            if (!/^STU-\d{3}$/.test(request.studentId ?? "")) {
                return {
                    success: false,
                    message: "Invalid student ID."
                };
            }

            if (request.studentId !== session.studentId) {
                return {
                    success: false,
                    message: "Unauthorized access denied."
                };
            }

            const parameters = {
                studentId: request.studentId
            };

            switch (request.intent) {

                case "record":
                    return await this.tools.getStudentRecord(parameters);

                case "timetable":
                    return await this.tools.getTimetable(parameters);

                case "eligibility":
                    return await this.tools.checkEligibility(parameters);
            }

        } catch (error) {
            return {
                success: false,
                message: "University service unavailable."
            };
        }
    }
}
