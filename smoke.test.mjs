import { test } from "node:test";
import assert from "node:assert/strict";
import { TestAI, createProject } from "@testingai/testai";

test("TC-001: TestAI environment initialization", async () => {
    const env = await TestAI.createTestingEnv({
        project: createProject(".")
    });

    try {
        assert.ok(env, "Testing environment should exist");
        assert.equal(typeof env.dispose, "function");

        console.log("TestAI environment created successfully.");
    } finally {
        await env.dispose();
    }
});
