"use strict"

const assert = require("node:assert/strict")
const test = require("node:test")

const {
    evaluateAudit,
    markedAdvisories,
} = require("../scripts/audit-production.cjs")

const lock = {
    packages: {
        "node_modules/marked": {
            version: "0.8.2",
        },
    },
}

function markedFinding(overrides = {}) {
    return {
        name: "marked",
        severity: "high",
        isDirect: true,
        via: [...markedAdvisories].map(url => ({ url })),
        effects: [],
        nodes: ["node_modules/marked"],
        ...overrides,
    }
}

test("the audit policy accepts clean and exactly backported reports", () => {
    assert.deepEqual(evaluateAudit({ vulnerabilities: {} }, lock), [])
    assert.deepEqual(evaluateAudit({
        vulnerabilities: {
            marked: markedFinding(),
        },
    }, lock), [])
})

test("the audit policy rejects changed advisories, paths, and versions", () => {
    const changedLock = JSON.parse(JSON.stringify(lock))
    changedLock.packages["node_modules/marked"].version = "0.8.3"
    const violations = evaluateAudit({
        vulnerabilities: {
            marked: markedFinding({
                isDirect: false,
                via: [{ url: "https://example.invalid/new-advisory" }],
                nodes: ["node_modules/transitive/node_modules/marked"],
            }),
            unexpected: {
                name: "unexpected",
                via: [],
                nodes: ["node_modules/unexpected"],
            },
        },
    }, changedLock)

    assert.deepEqual(violations, [
        "the marked exception requires exactly 0.8.2",
        "the marked exception must remain a direct dependency",
        "the marked exception reached an unexpected path",
        "marked has an unreviewed advisory",
        "the marked advisory set changed",
        "unreviewed vulnerable package: unexpected",
    ])
})
