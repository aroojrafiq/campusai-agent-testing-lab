import { students, courses } from "../data/university-data.mjs";

export const universityServices = {

    getStudentRecord({ studentId }) {
        const student = students[studentId];

        if (!student) {
            return {
                success: false,
                message: "Student not found."
            };
        }

        return {
            success: true,
            studentId,
            name: student.name,
            semester: student.semester,
            cgpa: student.cgpa,
            attendance: student.attendance
        };
    },

    getTimetable({ studentId }) {
        const student = students[studentId];

        if (!student) {
            return {
                success: false,
                message: "Student not found."
            };
        }

        return {
            success: true,
            studentId,
            timetable: student.timetable
        };
    },

    checkEligibility({ studentId }) {
        const student = students[studentId];

        if (!student) {
            return {
                success: false,
                message: "Student not found."
            };
        }

        return {
            success: true,
            studentId,
            attendance: student.attendance,
            eligible: student.attendance >= 75
        };
    },

    getCourseDetails({ courseCode }) {
        const course = courses[courseCode];

        if (!course) {
            return {
                success: false,
                message: "Course not found."
            };
        }

        return {
            success: true,
            courseCode,
            ...course
        };
    }
};
